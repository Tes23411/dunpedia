// Index shared DM edges once. A change of ownership then needs only feature-state updates.
function buildDunArcs(collection) {
    const edges = new Map(), paths = [], features = [];
    // Coordinates in Johor and Melaka exceed safe integer range when packed.
    const point = ([x,y]) => Math.round(x*1e7) + "," + Math.round(y*1e7);
    for (const {geometry, properties:{dm}} of collection.features) {
        const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
        for (const polygon of polygons) for (const ring of polygon) {
            const path = [];
            paths.push(path);
            let a = point(ring[0]);
            for (let i=1; i<ring.length; i++) {
                const b = point(ring[i]);
                if (a === b) continue;
                const id = a < b ? a + "/" + b : b + "/" + a;
                const edge = edges.get(id);
                if (edge) {
                    edge.right = dm;
                    path.push(null);
                } else {
                    const item = {left:dm, right:null, start:ring[i-1], end:ring[i]};
                    edges.set(id,item);
                    path.push(item);
                }
                a = b;
            }
        }
    }
    for (const path of paths) {
        let last = null, line;
        for (const edge of path) {
            if (edge) {
                if (!last || last.right !== edge.right) {
                    line = [edge.start];
                    features.push({type:"Feature", id:features.length,
                        properties:{left:edge.left,right:edge.right},
                        geometry:{type:"LineString", coordinates:line}});
                }
                line.push(edge.end);
            }
            last = edge;
        }
    }
    return {type:"FeatureCollection",features};
}

const districtPaint = new Map(), dunColors = new Map();
let arcs = [];
function installEditorLayers(geojson) {
    const map = editorMap;
    const collection = buildDunArcs(geojson);
    arcs = collection.features.map(f=>f.properties);
    map.addSource("dun-arcs",{type:"geojson",data:collection,tolerance:0.375});
    map.setPaintProperty("district-fill","fill-antialias",false);
    map.setPaintProperty("district-outline","line-opacity",0.38);
    map.setPaintProperty("district-outline","line-width",["interpolate",["linear"],["zoom"],7,0.32,13,0.85]);
    map.setPaintProperty("district-outline","line-color","#334155");
    for (const [id,color,width,flag] of [
        ["dun-border","#172e49",1.7,"boundary"],
        ["target-halo","#ffffff",6,"selected"],
        ["target-border","#101c35",3.4,"selected"]
    ]) {
        map.addLayer({id,type:"line",source:"dun-arcs",layout:{"line-cap":"round","line-join":"round"},
            paint:{"line-color":color,"line-width":width,
                "line-opacity":["case",["boolean",["feature-state",flag],false],1,0]}});
    }
    connectBalanceSlider();
    $("map-filter").onchange = renderSeats;
    $("osm-visible").onchange = () => map.setLayoutProperty("osm","visibility",$("osm-visible").checked?"visible":"none");
    // Add tiles after the editor is ready. Map editing remains usable offline.
    map.addSource("osm",{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize:256,maxzoom:19});
    map.addLayer({id:"osm",source:"osm",type:"raster",paint:{"raster-saturation":-0.42}},"district-fill");
}

function updateDunBorders() {
    for (const [id,arc] of arcs.entries()) {
        const left = owners[arc.left], right = arc.right ? owners[arc.right] : null;
        const boundary = left !== right || arc.right === null;
        const selected = boundary && (left === target || right === target);
        if (arc.boundary === boundary && arc.selected === selected) continue;
        editorMap.setFeatureState({source:"dun-arcs",id},{boundary,selected});
        Object.assign(arc,{boundary,selected});
    }
}

function refreshDistrictColors(totals, average) {
    const bySeat = $("map-filter").value === "seat";
    $("balance-key").hidden = bySeat;
    $("seat-key").hidden = !bySeat;
    $("range-label").textContent = "State average " + fmt(Math.round(average)) + " electors";
    const min = Math.ceil(average * (100 + lowerLimit) / 100 - 1e-8);
    const max = Math.floor(average * (100 + upperLimit) / 100 + 1e-8);
    $("elector-band").textContent = average <= 0 ? "No electorate data" :
        min > max ? "No whole-number total in range" :
        fmt(min) + " – " + fmt(max) + " electors";
    dunColors.clear();
    for (const {code} of proposedSeats) {
        const d = electorateDeviation(totals[code],average);
        dunColors.set(code,bySeat ? seatColors.get(code) :
            d === null || d < lowerLimit ? "#87929f" :
            d > upperLimit ? "#e33443" : "#1672e1");
    }
    for (const {dm} of data.districts) {
        const owner = owners[dm], color = owner === null ? "#ffb000" : dunColors.get(owner);
        const prev = districtPaint.get(dm);
        if (prev?.owner === owner && prev.color === color) continue;
        const paint = {owner,color};
        editorMap.setFeatureState({source:"districts",id:dm},paint);
        districtPaint.set(dm,paint);
    }
    updateTargetHighlight();
}

function connectBalanceSlider() {
    const low = $("lower-limit"), high = $("upper-limit");
    let frame = 0;
    function update() {
        lowerLimit = low.valueAsNumber;
        upperLimit = high.valueAsNumber;
        originalAnalytics = null;
        for (const input of [low, high]) {
            const fraction = (input.valueAsNumber - Number(input.min)) /
                (Number(input.max) - Number(input.min));
            input.style.setProperty("--cut", "calc(" + 100*fraction + "% + " + (10-20*fraction) + "px)");
            input.setAttribute("aria-valuetext", signedNumber(input.valueAsNumber) + "%");
        }
        $("limits").textContent = balanceLabel();
    }
    function redraw() {
        update();
        if (!frame) frame = requestAnimationFrame(() => {
            frame = 0;
            renderSeats();
        });
    }
    low.oninput = high.oninput = redraw;
    $("reset-limits").onclick = () => {
        low.value = -5;
        high.value = 5;
        redraw();
    };
    update();
}
