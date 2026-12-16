function installEditorLayers(geojson) {
    const map = editorMap;
    map.setPaintProperty("district-fill","fill-antialias",false);
    map.setPaintProperty("district-outline","line-opacity",0.38);
    map.setPaintProperty("district-outline","line-width",["interpolate",["linear"],["zoom"],7,0.32,13,0.85]);
    map.setPaintProperty("district-outline","line-color","#334155");
    $("osm-visible").onchange = () => map.setLayoutProperty("osm","visibility",$("osm-visible").checked?"visible":"none");
    // Add tiles after the editor is ready. Map editing remains usable offline.
    map.addSource("osm",{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize:256,maxzoom:19});
    map.addLayer({id:"osm",source:"osm",type:"raster",paint:{"raster-saturation":-0.42}},"district-fill");
}