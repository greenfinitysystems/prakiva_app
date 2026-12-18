import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { luaHighlights, scriptSuggestions, completionAt, hasScriptPermission, luaTokens, scriptHints, type LuaCatalogue, type LuaSuggestion, type ScriptPermission } from '../../services/lua-assistance';
import type { FunctionDefinition } from '../../services/function-configuration';
import type { ProcedureDefinition } from '../../services/procedure-configuration';
import '../../theme/styles/components/LuaEditor.css';

interface Props {value:string;onChange:(source:string)=>void;catalogue:LuaCatalogue;declaration:FunctionDefinition|ProcedureDefinition;onPermission:(permission:ScriptPermission)=>void;maxBytes?:number}
interface Edit {value:string;start:number;end:number}
/** Plain native text input keeps mobile keyboards/IME accessible; all assistance is local. */
export default function LuaEditor({value,onChange,catalogue,declaration,onPermission,maxBytes=4096}:Props){
    const id=useId(),input=useRef<HTMLTextAreaElement>(null),gutter=useRef<HTMLDivElement>(null),paint=useRef<HTMLPreElement>(null);
    const selection=useRef({start:0,end:0}),history=useRef<{undo:Edit[];redo:Edit[]}>({undo:[],redo:[]});
    const [scroll,setScroll]=useState(0);
    const [caret,setCaret]=useState(0),[focused,setFocused]=useState(false),[dismissed,setDismissed]=useState(false),[composing,setComposing]=useState(false),[active,setActive]=useState(0);
    const [browser,setBrowser]=useState(false),[search,setSearch]=useState(''),[group,setGroup]=useState('All'),[count,setCount]=useState(30),[pending,setPending]=useState<ScriptPermission|null>(null);
    const entries=useMemo(()=>scriptSuggestions(catalogue),[catalogue]);
    const completion=focused&&!dismissed&&!composing?completionAt(value,caret,entries):null;
    const hints=useMemo(()=>scriptHints(value,entries,declaration,maxBytes),[value,entries,declaration,maxBytes]);
    const candidates=entries.filter(e=>!e.branch&&(group==='All'||e.group===group)&&`${e.label} ${e.description}`.toLowerCase().includes(search.toLowerCase()));
    const highlights=useMemo(()=>luaHighlights(value),[value]);
    const syncPaint=()=>{if(input.current&&paint.current){paint.current.style.width=`${input.current.clientWidth}px`;paint.current.style.height=`${input.current.clientHeight}px`;paint.current.scrollTop=input.current.scrollTop;paint.current.scrollLeft=input.current.scrollLeft;}};
    useLayoutEffect(syncPaint,[value]);
    useLayoutEffect(()=>{const observer=new ResizeObserver(syncPaint);if(input.current)observer.observe(input.current);return()=>observer.disconnect();},[]);
    const bytes=new TextEncoder().encode(value).length;
    const snapshot=():Edit=>({value,start:selection.current.start,end:selection.current.end});
    const restore=(edit:Edit)=>{onChange(edit.value);selection.current={start:edit.start,end:edit.end};setCaret(edit.start);requestAnimationFrame(()=>{input.current?.focus({preventScroll:true});input.current?.setSelectionRange(edit.start,edit.end);selection.current={start:edit.start,end:edit.end};setCaret(edit.start);});};
    const commit=(text:string,start:number,end=start)=>{history.current.undo.push(snapshot());if(history.current.undo.length>120)history.current.undo.shift();history.current.redo=[];restore({value:text,start,end});setActive(0);};
    const rememberSelection=()=>{if(!input.current)return;selection.current={start:input.current.selectionStart,end:input.current.selectionEnd};setCaret(input.current.selectionStart);};
    const undo=(redo=false)=>{const from=redo?history.current.redo:history.current.undo,to=redo?history.current.undo:history.current.redo;const edit=from.pop();if(edit){to.push(snapshot());restore(edit);setPending(null);setDismissed(true);}};
    const insert=(entry:LuaSuggestion,automatic=false)=>{
        const range=automatic&&completion?{start:completion.from,end:completion.to}:selection.current;
        const text=entry.insert,end=range.start+(entry.caret??text.length);
        commit(value.slice(0,range.start)+text+value.slice(range.end),end);
        setPending(entry.permission&&!hasScriptPermission(declaration,entry.permission)?entry.permission:null);
        setDismissed(!entry.branch);if(automatic)setBrowser(false);
    };
    const prefixTokens=luaTokens(value.slice(0,caret)).filter(t=>!['comment','string'].includes(t.kind));
    let depth=0,callAt=-1;
    for(let i=prefixTokens.length-1;i>=0;i--){if(prefixTokens[i].text===')')depth++;else if(prefixTokens[i].text==='('){if(depth===0){callAt=i;break;}depth--;}}
    const call=callAt>=3?prefixTokens.slice(callAt-3,callAt).map(t=>t.text).join(''):'';
    const signature=entries.find(e=>e.group==='Helpers'&&e.path.join('.')===call);
    const jump=(line:number)=>{const offset=value.split('\n').slice(0,line-1).reduce((n,s)=>n+s.length+1,0);restore({value,start:offset,end:offset});};
    const lineY=Math.max(14,Math.min(280,14+(value.slice(0,caret).split('\n').length-1)*23-scroll));
    const suggestions=completion&&<div className="lua-completion-panel" style={{top:lineY>130?Math.max(4,lineY-174):lineY+26}} role="listbox" id={`${id}-suggestions`} aria-label="Lua suggestions">{completion.items.map((entry,index)=><button type="button" role="option" aria-selected={index===active} id={`${id}-item-${index}`} key={entry.id} onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(entry,true)}><code>{entry.label}</code><span>{entry.description}</span></button>)}</div>;
    return <section className="lua-assistant" aria-label={`${catalogue.mode==='function'?'Function':'Procedure'} script editor`}>
        <div className="lua-editor-toolbar"><strong>Lua source</strong><div><button type="button" onClick={()=>undo()} disabled={!history.current.undo.length}>Undo</button><button type="button" onClick={()=>undo(true)} disabled={!history.current.redo.length}>Redo</button><button type="button" aria-expanded={browser} onClick={()=>{rememberSelection();setBrowser(v=>!v);setDismissed(true);}}>Insert & help</button></div></div>
        <div className="lua-code-frame">
            <div className="lua-line-numbers" ref={gutter} aria-hidden="true">{value.split('\n').map((_,i)=><div className={hints.some(h=>h.line===i+1)?'has-note':undefined} key={i}>{i+1}</div>)}</div>
            <div className={`lua-code-surface${composing?' is-composing':''}`}>
            <pre className="lua-code-paint" ref={paint} aria-hidden="true">{highlights.map((part,i)=><span className={`lua-token-${part.kind}`} key={i}>{part.text}</span>)}{!value||value.endsWith('\n')?' ':''}</pre>
            <textarea ref={input} aria-label="Lua source" className="lua-code-input" value={value} rows={12} spellCheck={false} autoCorrect="off" autoCapitalize="off" wrap="off" aria-autocomplete="list" aria-controls={completion?`${id}-suggestions`:undefined} aria-activedescendant={completion?`${id}-item-${Math.min(active,completion.items.length-1)}`:undefined}
                onChange={e=>{history.current.undo.push(snapshot());if(history.current.undo.length>120)history.current.undo.shift();history.current.redo=[];setPending(null);onChange(e.target.value);selection.current={start:e.target.selectionStart,end:e.target.selectionEnd};setCaret(e.target.selectionStart);setDismissed(false);setActive(0);}}
                onSelect={rememberSelection} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} onScroll={()=>{if(input.current){setScroll(input.current.scrollTop);if(gutter.current)gutter.current.scrollTop=input.current.scrollTop;if(paint.current){paint.current.scrollTop=input.current.scrollTop;paint.current.scrollLeft=input.current.scrollLeft;}}}}
                onCompositionStart={()=>{setComposing(true);}} onCompositionEnd={()=>{setComposing(false);rememberSelection();}}
                onKeyUp={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();}}}
                onKeyDown={e=>{
                    if(e.nativeEvent.isComposing)return;
                    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);return;}
                    if((e.ctrlKey||e.metaKey)&&e.key===' '){e.preventDefault();setDismissed(false);setFocused(true);return;}
                    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setDismissed(true);return;}
                    if(completion&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();setActive(n=>(n+(e.key==='ArrowDown'?1:-1)+completion.items.length)%completion.items.length);return;}
                    if(completion&&e.key==='Tab'){e.preventDefault();insert(completion.items[Math.min(active,completion.items.length-1)],true);return;}
                    if(e.key==='Tab'){e.preventDefault();const {start,end}=selection.current;if(!e.shiftKey)commit(value.slice(0,start)+'  '+value.slice(end),start+2);return;}
                    if(e.key==='Enter'){e.preventDefault();const {start,end}=selection.current,line=value.slice(0,start).split('\n').at(-1)??'',indent=/^\s*/.exec(line)![0],extra=/\b(then|do|else|repeat)\s*$/.test(line)?'  ':'';commit(value.slice(0,start)+'\n'+indent+extra+value.slice(end),start+1+indent.length+extra.length);setDismissed(true);}
                }}/>
            </div>
            {suggestions}
        </div>
        <div className="lua-editor-meta"><span>Line {value.slice(0,caret).split('\n').length} · {bytes}/{maxBytes} bytes</span><span>Offline assistance · Tab accepts a suggestion</span></div>
        {signature&&<div className="lua-signature" role="status"><code>{signature.label}</code><span>{signature.description}</span></div>}
        {pending&&!hasScriptPermission(declaration,pending)&&<div className="lua-permission" role="status"><p>Inserted code needs <strong>{pending.kind==='channels'?`ownership of ${pending.id}.${pending.channel}`:`${pending.kind.replaceAll('_',' ')}: ${pending.id}`}</strong>. {pending.kind==='channels'?'Adding ownership starts with safe value 0. Review the channel safe/completion values above.':'Declarations control access and execution order.'}</p><button type="button" onClick={()=>{onPermission(pending);setPending(null);}}>Add {pending.kind==='channels'?'channel ownership':pending.kind==='endpoint_actions'?'OUT action permission':'dependency'}</button><button type="button" onClick={()=>setPending(null)}>Later</button></div>}
        {browser&&<div className="lua-insert-browser"><header><strong>Insert from this controller</strong><button type="button" onClick={()=>setBrowser(false)}>Close help</button></header><div className="lua-browser-filters"><input aria-label="Search scripting reference" placeholder="Search values, methods or examples" value={search} onChange={e=>{setSearch(e.target.value);setCount(30);}}/><select aria-label="Scripting category" value={group} onChange={e=>{setGroup(e.target.value);setCount(30);}}>{['All','Values','Helpers',...(catalogue.mode==='procedure'?['Actions']:[]),'Templates'].map(g=><option key={g}>{g}</option>)}</select></div><p>Insert at the saved cursor position or replace selected text. Templates are starting points: edit their values before use.</p><div className="lua-browser-results">{candidates.slice(0,count).map(entry=><article key={entry.id}><div><code>{entry.label}</code><p>{entry.description}</p></div><button type="button" aria-label={`Insert ${entry.label}`} onClick={()=>insert(entry)}>Insert</button></article>)}</div>{!candidates.length&&<p>No matching supported items.</p>}{count<candidates.length&&<button type="button" onClick={()=>setCount(n=>n+30)}>Show more ({candidates.length-count})</button>}</div>}
        <details className="lua-checks"><summary>Script checks · {hints.length?hints.length+' notes':'no obvious issues'}</summary><p>Local checks cover brackets, literal references, missing read declarations and source size. They do not compile or run Lua. Apply validates compilation; the debugger inspects execution.</p>{hints.map((hint,i)=><button type="button" key={i} onClick={()=>jump(hint.line)}>Line {hint.line}: {hint.message}</button>)}</details>
    </section>;
}
