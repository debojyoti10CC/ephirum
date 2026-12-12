import {test} from "node:test";
import assert from "node:assert/strict";
import {planningShortcut} from "../src/ui/planning-shortcuts.ts";
const event={key:"w",repeat:false,ctrlKey:false,altKey:false,metaKey:false,shiftKey:false,isComposing:false};
test("keyboard shortcuts teach only implemented tactical actions",()=>{
  for(const [key,action] of [["ArrowUp","north"],["d","east"],["s","south"],["a","west"],[" ","wait"],["f","attack"]])assert.equal(planningShortcut({...event,key},false),action);
  assert.equal(planningShortcut({...event,key:"b"},false),null);
});
test("editing, key repeats, composition and modifier shortcuts never trigger game actions",()=>{
  assert.equal(planningShortcut(event,true),null);
  for(const flag of ["repeat","ctrlKey","altKey","metaKey","shiftKey","isComposing"])assert.equal(planningShortcut({...event,[flag]:true},false),null);
});
