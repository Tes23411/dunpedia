"""Non-destructive DUNpedia migration; run from CLI after a database backup."""
import argparse, getpass, json, hashlib, pathlib, re, subprocess, sys
import mysql.connector

ROOT = pathlib.Path(__file__).resolve().parent

def parse_args():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--host', default='127.0.0.1')
    p.add_argument('--port', type=int, default=3306)
    p.add_argument('--database', default='dun_practice')
    p.add_argument('--user', default='root')
    p.add_argument('--admin-email', help='Create an administrator if this email does not exist')
    p.add_argument('--admin-username', default='administrator')
    p.add_argument('--legacy-owner', help='Existing account email to receive legacy drafts; otherwise preserve only')
    p.add_argument('--skip-adjacency', action='store_true')
    p.add_argument('--php', default='php', help='PHP CLI executable for password hashing')
    return p.parse_args()

def password_hash(php):
    pwd = getpass.getpass('New admin password (12+ characters, max 72 UTF-8 bytes): ')
    if len(pwd) < 12 or len(pwd.encode()) > 72 or '\x00' in pwd:
        raise ValueError('Invalid password length')
    if pwd != getpass.getpass('Repeat password: '):
        raise ValueError('Passwords differ')
    return subprocess.run([php, '-r', 'echo password_hash(stream_get_contents(STDIN), PASSWORD_DEFAULT);'], input=pwd.encode(), stdout=subprocess.PIPE, check=True).stdout.decode()

def migration(db, c, args):
    c.execute('SHOW COLUMNS FROM district')
    cols = {r[0] for r in c.fetchall()}
    if not {'region','dm','original','geometry_geojson','voters'} <= cols:
        raise ValueError('Expected existing district table with JSON geometry. Run the baseline importer on a fresh database first.')
    c.execute('SELECT region, COUNT(*) FROM district GROUP BY region')
    counts = dict(c.fetchall())
    if counts != {'Melaka':211,'Johor':949}:
        raise ValueError(f'Unexpected baseline counts: {counts}; no draft migration attempted')
    c.execute("SELECT COLUMN_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='district' AND COLUMN_NAME IN ('region','dm')")
    collations = {v for _,v in c.fetchall()}
    if len(collations)!=1 or not re.fullmatch(r'utf8mb4_[a-zA-Z0-9_]+', next(iter(collations)) or ''):
        raise ValueError('district.region and district.dm must share an utf8mb4 collation')
    collation=next(iter(collations))
    # DDL auto-commits; idempotent CREATE statements deliberately do not alter old data.
    ddl=(ROOT/'workspace.sql').read_text().replace('DEFAULT CHARSET=utf8mb4;', f'DEFAULT CHARSET=utf8mb4 COLLATE={collation};')
    for statement in ddl.split(';'):
        if statement.strip(): c.execute(statement)
    c.execute("SHOW TABLES LIKE 'dm_election'")
    if not c.fetchone():
        c.execute('''CREATE TABLE dm_election (region VARCHAR(20) NOT NULL,election_year SMALLINT UNSIGNED NOT NULL,dm VARCHAR(30) NOT NULL,source_seat VARCHAR(10) NOT NULL,registered INT UNSIGNED NULL,ballots_issued INT UNSIGNED NULL,valid_votes INT UNSIGNED NULL,rejected_votes INT UNSIGNED NULL,unreturned_ballots INT UNSIGNED NULL,candidates JSON NOT NULL,issue VARCHAR(255) NULL,PRIMARY KEY(region,election_year,dm)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4''')
    db.commit()
    if args.admin_email:
        email=args.admin_email.strip().lower()
        username=args.admin_username.strip()
        if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email) or len(email)>254 or not 3<=len(username)<=80 or any(ord(x)<32 for x in username): raise ValueError('Invalid administrator identity')
        c.execute('SELECT role FROM users WHERE email=%s',(email,)); existing=c.fetchone()
        if existing:
            if existing[0]!='admin': raise ValueError('Refusing to elevate an existing user automatically')
            print('Administrator already exists; unchanged.')
        else:
            h=password_hash(args.php)
            c.execute("INSERT INTO users(username,email,password_hash,role) VALUES(%s,%s,%s,'admin')",(username,email,h))
        db.commit()
    if args.legacy_owner:
        c.execute('SELECT user_id FROM users WHERE email=%s',(args.legacy_owner.strip().lower(),)); user=c.fetchone()
        if not user: raise ValueError('Legacy owner does not exist. Register or provision account first.')
        c.execute("SHOW TABLES LIKE 'draft'")
        if c.fetchone():
            c.execute('SHOW COLUMNS FROM draft'); names={r[0] for r in c.fetchall()}
            c.execute('SELECT region,owners,revision,'+('proposed_seats' if 'proposed_seats' in names else 'NULL')+' FROM draft')
            drafts=c.fetchall()
            for region,raw,rev,raw_seats in drafts:
                c.execute('SELECT plan_id FROM legacy_migration WHERE region=%s',(region,))
                if c.fetchone(): print('Already migrated:',region);continue
                c.execute('SELECT code,name FROM seat WHERE region=%s ORDER BY code',(region,)); base=[{'code':x,'name':y} for x,y in c.fetchall()]
                seats=json.loads(raw_seats) if raw_seats else base
                owners=json.loads(raw)
                codes=set()
                for s in seats:
                    if not re.fullmatch(r'N\.(0[1-9]|[1-9][0-9])',s['code']) or s['code'] in codes or not 1<=len(s['name'].strip())<=120 or any(ord(x)<32 or ord(x)==127 for x in s['name']): raise ValueError('Invalid legacy seat')
                    codes.add(s['code'])
                c.execute('SELECT dm FROM district WHERE region=%s',(region,)); ids={x[0] for x in c.fetchall()}
                if not ids or set(owners)!=ids or not set(owners.values())<=codes: raise ValueError('Invalid legacy ownership for '+region)
                c.execute('INSERT INTO plan(owner_id,region,name,revision,legacy_region) VALUES(%s,%s,%s,%s,%s)',(user[0],region,region+' legacy draft',max(1,rev),region)); pid=c.lastrowid
                c.executemany('INSERT INTO plan_seat(plan_id,seat_code,name) VALUES(%s,%s,%s)',[(pid,s['code'],s['name']) for s in seats])
                c.executemany('INSERT INTO plan_district(plan_id,region,dm,seat_code) VALUES(%s,%s,%s,%s)',[(pid,region,dm,code) for dm,code in owners.items()])
                c.execute('INSERT INTO legacy_migration(region,plan_id) VALUES(%s,%s)',(region,pid)); print('Migrated',region,'to plan',pid)
            db.commit()
    else: print('Legacy draft table preserved. Use --legacy-owner EMAIL to migrate it explicitly.')
    if not args.skip_adjacency:
        from shapely.geometry import shape
        from shapely import make_valid
        from shapely.ops import unary_union
        from shapely.strtree import STRtree
        def polygons(g):
            if g.geom_type=='Polygon': return [g]
            if hasattr(g,'geoms'): return [p for v in g.geoms for p in polygons(v)]
            return []
        for region in counts:
            c.execute('SELECT dm,geometry_geojson FROM district WHERE region=%s ORDER BY dm',(region,)); rows=c.fetchall()
            digest=hashlib.sha256(); geometries=[]
            for dm,raw in rows:
                digest.update(dm.encode()); digest.update(raw.encode())
                g=unary_union(polygons(make_valid(shape(json.loads(raw)))))
                if g.is_empty: raise ValueError('Empty repaired geometry '+dm)
                geometries.append(g)
            tree=STRtree(geometries); edges=[]
            for i,g in enumerate(geometries):
                for j in tree.query(g):
                    j=int(j)
                    if j<=i: continue
                    # Positive shared boundary, not point-only contact. No fuzzy island bridging.
                    if g.boundary.intersection(geometries[j].boundary).length > 1e-8:
                        edges.append((region,rows[i][0],rows[j][0]))
            c.execute('DELETE FROM district_adjacency WHERE region=%s',(region,))
            if edges: c.executemany('INSERT INTO district_adjacency(region,dm_a,dm_b) VALUES(%s,%s,%s)',edges)
            c.execute('INSERT INTO adjacency_metadata(region,district_count,edge_count,geometry_digest) VALUES(%s,%s,%s,%s) ON DUPLICATE KEY UPDATE district_count=VALUES(district_count),edge_count=VALUES(edge_count),geometry_digest=VALUES(geometry_digest)',(region,len(rows),len(edges),digest.hexdigest()))
            db.commit(); print(region,':',len(edges),'adjacency edges')
    print('Migration complete. Original seat, district and draft records were not modified.')

def main():
    args=parse_args(); db=mysql.connector.connect(host=args.host,port=args.port,user=args.user,password=getpass.getpass('MySQL password: '),database=args.database,charset='utf8mb4',autocommit=False)
    c=db.cursor()
    try: migration(db,c,args)
    except Exception:
        db.rollback(); raise
    finally: c.close();db.close()
if __name__=='__main__': main()
