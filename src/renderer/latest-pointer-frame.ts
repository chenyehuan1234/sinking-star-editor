/** Process only the most recent passive pointer position in each frame. */
export class LatestPointerFrame<T> {
  private pending?: number;
  private value?: T;

  constructor(
    private handle:(event:T)=>void,
    private schedule:(callback:FrameRequestCallback)=>number=callback=>requestAnimationFrame(callback),
    private cancelFrame:(id:number)=>void=id=>cancelAnimationFrame(id),
  ){}

  push(event:T){
    this.value=event;
    if(this.pending!==undefined)return;
    this.pending=this.schedule(()=>{
      this.pending=undefined;
      const value=this.value;
      this.value=undefined;
      if(value!==undefined)this.handle(value);
    });
  }

  cancel(){
    if(this.pending!==undefined)this.cancelFrame(this.pending);
    this.pending=undefined;
    this.value=undefined;
  }
}
