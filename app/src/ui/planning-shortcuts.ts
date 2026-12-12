const shortcuts: Readonly<Record<string,string>> = Object.freeze({
  arrowup:"north",w:"north",arrowright:"east",d:"east",arrowdown:"south",s:"south",arrowleft:"west",a:"west"," ":"wait",f:"attack",
});
export function planningShortcut(event: Pick<KeyboardEvent,"key"|"repeat"|"ctrlKey"|"altKey"|"metaKey"|"shiftKey"|"isComposing">, editing: boolean): string | null {
  if(editing || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing)return null;
  return shortcuts[event.key.toLowerCase()]??null;
}

export function bindPlanningShortcuts(container: HTMLElement): () => void {
  const listener=(event:KeyboardEvent)=>{
    const enabled=container.querySelector<HTMLInputElement>("#keyboard-planning")?.checked;
    if(!enabled)return;
    const target=event.target;
    const editing=target instanceof HTMLElement && (target.isContentEditable || !!target.closest("input,textarea,select,button,a,[role=textbox]"));
    const action=planningShortcut(event,editing);
    if(!action)return;
    const button=container.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    if(!button || button.matches(":disabled"))return;
    event.preventDefault();button.click();
  };
  document.addEventListener("keydown",listener);
  return ()=>document.removeEventListener("keydown",listener);
}
