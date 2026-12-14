# DUNpedia — checkpoint 13F

Portable Windows/Laragon build, immediately before Step 14. The constituency Wiki, election tables, 2026 demographic charts, past turnout, MySQL APIs, GeoJSON import and interactive MapLibre Wiki maps are implemented. The redelineation editor is design-only (no database connection, transfers, analytics or draft saves yet).

## First installation on a laptop

1. Install/start Laragon with PHP (PDO MySQL enabled) and MySQL 8.0 (the previous machine used 8.0.30). Start MySQL. Apache is optional if using the PHP development server.
2. Extract this ZIP into `C:\projekdiploma` so `setup.bat`, `dun-private` and `www` are directly inside it. You may also use another directory; the APIs resolve private paths relative to the application. Do not expose the package root or `dun-private` as a web document root.
3. Open Laragon Terminal (CMD). Run `cd /d C:\projekdiploma` then `setup.bat`. Default credentials: MySQL on 127.0.0.1:3306, database `dun_practice`, local root account with blank password. If yours differ, copy `dun-private\db.local.example.php` to `dun-private\db.local.php` and edit it **before** setup. Never commit that local file.
4. Setup downloads pinned MapLibre GL JS 5.24.1 JS, CSS and license from jsDelivr into `www\dun-build\vendor\maplibre`, then creates the database/tables and imports the bundled records and all 1,160 boundaries. The downloads require internet on first installation unless these files are copied from the other device. It does not install Laragon, MySQL, PHP or Git.
5. If Laragon's document root is `C:\projekdiploma\www`, start Apache and open `http://localhost/dun-build/index.html?state=Melaka`. Otherwise run `start-local.bat` in a separate Laragon terminal (leave it open) and use `http://127.0.0.1:8000/dun-build/index.html?state=Melaka`. That is a local-only development server, not production hosting.
6. Run `verify.bat` for Apache, or `verify.bat http://127.0.0.1:8000/dun-build` for the local PHP server. This tests API counts, filter, stable IDs, errors and ETag/304. Open the Wiki and map-test pages to check the browser/WebGL rendering.

The importer can be rerun with the same baseline. It upserts electoral records and geometry, checks IDs and original ownership, preserves draft records, and refuses incompatible existing IDs or populated native geometry columns. **Back up any existing database first.** It does not recover unsaved code or draft changes from your other computer. On a fresh install the `district` table has only the JSON geometry column. DDL (schema changes) is separate from the transactional row import.

## Pages and APIs (relative to /dun-build/)

- `index.html?state=Melaka` and `index.html?state=Johor`: live Wiki.
- `map-test.html?state=Melaka` and `map-test.html?state=Johor`: whole-state MapLibre tests.
- `map-test.html?state=Melaka&seat=N.16`: filtered map test.
- `editor.html`: original design checkpoint. The placeholder buttons are disabled and no Step 14 JavaScript runs.
- `api/check.php`: database counts.
- `api/read.php?state=Melaka`: articles, polling district electorate, original ownership and optional saved draft/revision.
- `api/geometry.php?state=Melaka&seat=N.16`: GeoJSON FeatureCollection, stable DM IDs, cache headers. Omit `seat` for the whole state.

## Git and GitHub

Keep the ZIP outside the project directory after extraction. Run `setup-github.bat` from the package root. It initializes a local Git repository (main), stages the checkpoint and makes a commit. Configure Git author identity if prompted. The script does not replace an existing origin. If GitHub CLI (`gh`) is installed, it offers to authenticate and create/push a **new private repository** named `dunpedia`. The user must approve the prompt and complete browser sign-in. Install Git for Windows and GitHub CLI separately if needed.

Manual alternative after local setup:

```cmd
git init -b main
git add .
git commit -m "DUNpedia checkpoint through Step 13F"
```

Create an empty **private** repo at https://github.com/new (do not initialize a README there). Then use the actual URL shown by GitHub:

```cmd
git remote add origin YOUR_REPO_URL
git push -u origin main
```

On the other PC, clone the actual remote URL into a suitable directory and run `setup.bat` there. To synchronize subsequent code changes, commit/push on one computer and pull on the other. The database itself does not sync via Git. Do not commit DB credentials, raw voter records, or database backups. The included records are the lesson's aggregate extracts; downloaded MapLibre files are ignored and reproducibly installed by setup. For non-default Git author privacy, use GitHub's no-reply address.

## Data provenance and limitations

- Design files recovered from `DUNpedia-Design.zip`; lesson data from `DUNpedia-Inputs.zip`; article and data logic from `DUNpedia-Build-Along.html`. The boundary geometries were recovered from the `geometry_json` values in the older `DUNpedia-Lab.zip` (`setup/02_data.sql`). No SQL from the older architecture is executed. All 1,160 boundaries were joined to the practice records using state, DM ID and constituency code. All recovered polygons are MultiPolygons. No deliberate simplification or projection was performed. These are the older archive's coordinate values, not a guaranteed byte-identical copy of the other device's generated GeoJSON files.
- ElectionData.MY, 2018 Subdivision of Peninsular Malaysia (Voting Districts), CC0: https://electiondata.my/data-catalogue/peninsular-2018-dm/. Other source information is in `dun-private/SOURCE-NOTES.txt`. Ethnicity includes modelled values; the mapped electorate excludes early voters without polygons (12,531 Melaka; 24,751 Johor).
- The 1,160 recovered shapes passed Shapely planar checks. MySQL JSON storage intentionally does not claim geographic validity or support a native spatial index; overlap/contiguity checks remain future work.
- Local MapLibre binaries are downloaded by setup, not embedded; this build environment could not reach the CDN. The existing design's bundled font files are not included; system font fallbacks are used. No private GitHub remote has been created by this package until you run and authenticate the GitHub script.
- PHP and JS syntax and source data matching were checked during packaging. A live MySQL/Windows/Laragon/WebGL run was not possible in the packaging environment. Use the provided verification script and map tests on the laptop.
