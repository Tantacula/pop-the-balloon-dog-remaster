"use strict";
// Portable .poplvl v1. The native reader in wide-src/custom.cpp accepts
// the same limited vocabulary. Never pass user data to the MOD interpreter.
const LevelFile=(()=>{
    const side=50,maxTiles=200,maxExtras=110,maxSaws=10,maxBytes=16384;
    const objects=['tack','kity','porc','bhiv','fire','batt','matc','dflt'];
    const cell=(x,y)=>x*side+y;
    // Files use 1..5 for the campaign tracks and 0 for silence.
    const campaignMusic=number=>1+(number-1)%5;
    const musicKey=track=>track?'balloon'+(track-1):null;
    const original=number=>({...GAMEDATA.levels[number-1],music:campaignMusic(number)});
    function parse(text){
        if(text.length>maxBytes||/[^\x20-\x7e\r\n]/.test(text))throw Error('Invalid level file.');
        const lines=text.replaceAll('\r\n','\n').split('\n');
        if(lines.at(-1)==='')lines.pop();
        if(lines.shift()!=='POP! 1')throw Error('Expected a Pop! .poplvl file (version 1).');
        const hasMusic=/^music [0-5]$/.test(lines[0]),firstRow=hasMusic?3:2;
        const music=hasMusic?Number(lines.shift().slice(6)):1;
        const tiles=[],extras=[],used=new Map(),saws=[],seen=new Set();
        let start=null,ends=0,ports=0,items=0;
        for(const [i,line] of lines.entries()){
            const fail=()=>{throw Error('Invalid level data on line '+(i+firstRow)+'.');};
            const [type,...args]=line.split(' ');
            const directed=type==='s'||type==='r',saw=type==='sawb';
            const prop=type==='g'&&args.length===3?args.pop():null;
            if(prop!==null&&!objects.includes(prop))fail();
            if(args.length!==(saw?4:directed?3:2)||args.some(n=>!/^[0-9]{1,2}$/.test(n)||+n>=side))fail();
            const [x,y,a=0,b]=args.map(Number),k=cell(x,y);
            if(saw){
                if(saws.length>=maxSaws||seen.has(k)||(x===a)===(y===b))fail();
                seen.add(k);
                saws.push([x,y,type,a,b,'S'+String(saws.length+1).padStart(3,'0')]);
                continue;
            }
            if(!['s','e','g','y','r'].includes(type)||a>3||used.has(k)||tiles.length>=maxTiles)fail();
            if(type==='s'){
                if(start)fail();
                start=[x,y,a];
            }
            if(type==='e')ends++;
            if(prop)extras.push([x,y,prop,prop==='dflt'?'def'+ports++:'O'+String(items++).padStart(3,'0')]);
            used.set(k,prop||type);
            tiles.push([x,y,type,type==='r'?a:0]);
        }
        if(!start||ends!==1)throw Error('Place one start and one finish.');
        if(ports!==0&&ports!==2)throw Error('Transporters must form one pair.');
        if(extras.length+saws.length>maxExtras)throw Error('Too many objects.');
        for(const [x,y,,u,v] of saws){
            for(const k of [cell(x,y),cell(u,v)])if(!['g','y'].includes(used.get(k)))
                throw Error('Both saw endpoints need plain green or yellow balloons.');
        }
        return {start,tiles,extras:extras.concat(saws),music};
    }
    function encode(level){
        const rows=['POP! 1'],props=new Map(),saws=[];
        const {music=1}=level;
        if(!Number.isInteger(music)||music<0||music>5)throw Error('Invalid music track.');
        if(music!==1)rows.push('music '+music);
        for(const [x,y,t,u,v] of level.extras){
            if(t==='sawb')saws.push([t,x,y,u,v].join(' '));
            else props.set(cell(x,y),t);
        }
        // Only supported props are rendered. Original 79 also has a stray
        // unused tack at (5,5) in empty space. Do not invent a platform.
        for(const [x,y,t,d] of level.tiles){
            const row=[t,x,y];
            if(t==='s')row.push(level.start[2]);
            else if(t==='r')row.push(d);
            else if(props.has(cell(x,y)))row.push(props.get(cell(x,y)));
            rows.push(row.join(' '));
        }
        return rows.concat(saws).join('\n')+'\n';
    }
    function name(value){
        return String(value||'').replace(/\.poplvl$/i,'').replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'')
            .slice(0,60).trim().replace(/[. ]+$/,'')||'My level';
    }
    async function read(file){
        if(!file||file.size>maxBytes)throw Error('Choose a .poplvl file up to 16 KB.');
        const bytes=new Uint8Array(await file.arrayBuffer());
        return {level:parse(String.fromCharCode(...bytes)),title:name(file.name)};
    }
    function download(level,title){
        const text=encode(level);
        parse(text);
        const link=document.createElement('a');
        link.download=name(title)+'.poplvl';
        link.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    // Works between separate file:// documents even with storage disabled.
    function link(page,level,title){
        const text=encode(level);
        parse(text);
        return page+'#'+new URLSearchParams({custom:text,title:name(title)});
    }
    function fromHash(hash){
        if(!hash.startsWith('#custom='))return null;
        if(hash.length>maxBytes*3+1024)throw Error('Level link is too long.');
        const p=new URLSearchParams(hash.slice(1));
        return {level:parse(p.get('custom')),title:name(p.get('title'))};
    }
    return {side,maxTiles,maxExtras,maxSaws,maxBytes,objects,cell,parse,encode,read,download,link,fromHash,name,
        campaignMusic,musicKey,original};
})();
