async function readGeometry(region, seat = null) {
    const params = new URLSearchParams({ state: region });
    if (seat !== null) params.set("seat", seat);
    const res = await fetch("api/geometry.php?" + params.toString());
    if (!res.ok) throw Error("Geometry request failed: " + res.status);
    const data = await res.json();
    if (data.type !== "FeatureCollection" || !Array.isArray(data.features) || !data.features.length)
        throw Error("Invalid GeoJSON collection");
    return data;
}
function geometryBounds(geojson) {
    const bounds = new maplibregl.LngLatBounds();
    function visit(coords) {
        if (!Array.isArray(coords)) return;
        if (Number.isFinite(coords[0]) && Number.isFinite(coords[1]))
            bounds.extend([coords[0], coords[1]]);
        else for (const part of coords) visit(part);
    }
    for (const f of geojson.features) visit(f.geometry.coordinates);
    if (bounds.isEmpty()) throw Error("No geographical coordinates");
    return bounds;
}
function createDistrictMap(container, geojson) {
    const map = new maplibregl.Map({
        container,
        style: {
            version: 8,
            sources: {
                districts: {
                    type: "geojson",
                    data: geojson,
                    promoteId: "dm",
                    attribution: "ElectionData.MY",
                },
            },
            layers: [
                { id: "background", type: "background", paint: { "background-color": "#edf2f7" } },
                {
                    id: "district-fill",
                    type: "fill",
                    source: "districts",
                    paint: {
                        "fill-color": [
                            "case",
                            ["boolean", ["feature-state", "selected"], false],
                            "#d94b55",
                            "#91b6df",
                        ],
                        "fill-opacity": 0.85,
                    },
                },
                {
                    id: "district-outline",
                    type: "line",
                    source: "districts",
                    paint: { "line-color": "#345b88", "line-width": 0.8 },
                },
            ],
        },
        bounds: geometryBounds(geojson),
        fitBoundsOptions: { padding: 30, maxZoom: 14, duration: 0 },
        minZoom: 4,
        maxZoom: 18,
        dragRotate: false,
        pitchWithRotate: false,
    });
    map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        container === "map" ? "bottom-left" : "top-right",
    );
    map.touchZoomRotate.disableRotation();
    return map;
}
