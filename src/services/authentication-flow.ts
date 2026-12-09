type Data=Record<string,unknown>;
interface Options {signal?:AbortSignal;now?:()=>number;wait?:(ms:number)=>Promise<void>;error?:(message:string,code:string)=>Error}
/** No password persistence/retransmission: polling carries only the temporary bearer ID. */
export async function awaitOwnerAuthentication(initial:Data,poll:(ticket:string)=>Promise<Data>,options:Options={}):Promise<Data> {
    const now=options.now??(()=>performance.now()),wait=options.wait??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
    const fail=options.error??((message:string)=>new Error(message)),deadline=now()+60000;
    const check=()=>{if(options.signal?.aborted)throw fail('Sign-in cancelled.','AUTHENTICATION_CANCELLED');if(now()>=deadline)throw fail('Sign-in took too long. Please try again.','AUTHENTICATION_TIMEOUT');};
    let data=initial,ticket:string|undefined;
    for(;;) {
        check();
        if(data.authenticated===true&&data.authentication_pending!==true)return data;
        if(data.authentication_pending!==true||typeof data.authentication_id!=='string'||! /^[a-f0-9]{32}$/.test(data.authentication_id)||(ticket!==undefined&&data.authentication_id!==ticket))throw fail('The controller returned an invalid sign-in response.','INVALID_AUTHENTICATION_RESPONSE');
        ticket=data.authentication_id;
        const delay=typeof data.poll_after_ms==='number'&&Number.isFinite(data.poll_after_ms)?Math.min(1000,Math.max(100,data.poll_after_ms)):250;
        await wait(delay);check();data=await poll(ticket);
    }
}
