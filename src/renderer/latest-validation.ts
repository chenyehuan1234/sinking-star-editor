type Validation<T>={
  run:()=>Promise<T>;
  resolve:(value:T|undefined)=>void;
  reject:(error:unknown)=>void;
};

/** Automatic checks may replace one waiting check. Explicit checks use the API directly. */
export class LatestValidation<T>{
  private running=false;
  private pending?:Validation<T>;

  submit(run:()=>Promise<T>):Promise<T|undefined>{
    this.clear();
    return new Promise((resolve,reject)=>{
      this.pending={run,resolve,reject};
      void this.pump();
    });
  }

  clear(){
    this.pending?.resolve(undefined);
    this.pending=undefined;
  }

  private async pump(){
    if(this.running)return;
    this.running=true;
    try{
      while(this.pending){
        const next=this.pending;
        this.pending=undefined;
        try{next.resolve(await next.run());}catch(error){next.reject(error);}
      }
    }finally{this.running=false;}
  }
}
