let testMap;
async function startMapTest(){
 const seat=new URLSearchParams(location.search).get("seat");
 const geojson=await readGeometry(state,seat);
 testMap=createDistrictMap("map-test",geojson);
 testMap.on("error",e=>{$("status").textContent=e.error?.message||"Map error";console.error(e.error);});
 testMap.once("load",()=>{
  $("status").textContent=state+" — "+geojson.features.length+" polling districts displayed.";
  let selected=null;
  testMap.on("click","district-fill",e=>{
   const f=e.features?.[0];if(!f)return;const id=f.properties.dm;
   if(selected!==null)testMap.setFeatureState({source:"districts",id:selected},{selected:false});
   if(selected===id){selected=null;$("selection").textContent="No district selected";return;}
   selected=id;testMap.setFeatureState({source:"districts",id},{selected:true});
   $("selection").textContent=id+" — "+f.properties.name+" — "+f.properties.original;
  });
  testMap.on("mouseenter","district-fill",()=>testMap.getCanvas().style.cursor="pointer");
  testMap.on("mouseleave","district-fill",()=>testMap.getCanvas().style.cursor="");
 });
}
startMapTest().catch(e=>{$("status").textContent=e.message;console.error(e);});
