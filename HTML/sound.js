"use strict";
class Sound {
    constructor(update=()=>{}){
        this.update=update;
        this.samples={};this.selection=0;this.track='introtag';
        this.channels={};this.outputs={};
        let saved;
        try{saved=JSON.parse(localStorage.getItem('pop3d.audio'));}catch{}
        for(const [key,fallback] of [['music',75],['effects',80]]){
            const config=saved?.[key];
            const volume=Number.isInteger(config?.volume)?clamp(config.volume,0,100):fallback;
            const last=Number.isInteger(config?.last)?clamp(config.last,1,100):fallback;
            this.channels[key]={on:volume>0&&config?.on!==false,volume,last:volume||last};
        }
        const restore=Object.keys(this.channels).filter(k=>Array.isArray(saved?.restore)&&saved.restore.includes(k));
        this.restore=restore.length?restore:null;
    }
    get enabled(){return this.channels.music.on||this.channels.effects.on;}
    get running(){return this.ctx?.state==='running';}
    apply(save=true){
        if(save)try{
            localStorage.setItem('pop3d.audio',JSON.stringify({...this.channels,restore:this.restore}));
        }catch{}
        for(const [key,node] of Object.entries(this.outputs)){
            const channel=this.channels[key];
            const volume=channel.on?channel.volume/100:0;
            const level=volume*(key==='music' ? .75 : .70);
            if(save)node.gain.setTargetAtTime(level,this.ctx.currentTime,.012);
            else node.gain.value=level;
        }
        this.update();
    }
    set(key,on,volume){
        const ch=this.channels[key];
        if(volume!==undefined){
            ch.volume=clamp(Math.round(volume),0,100);
            if(ch.volume)ch.last=ch.volume;
            on=ch.volume>0;
        }
        ch.on=on;
        if(on&&!ch.volume)ch.volume=ch.last;
        this.restore=null;
        this.unlock();
        this.apply();
    }
    unlock(){
        if(!this.enabled||!window.AudioContext||this.running)return;
        if(this.ctx){this.ctx.resume().catch(this.update);return;}
        const c=this.ctx=new AudioContext({latencyHint:'interactive'});
        this.master=c.createGain();this.master.connect(c.destination);
        for(const key of Object.keys(this.channels)){
            const gain=this.outputs[key]=c.createGain();
            gain.connect(this.master);
        }
        this.apply(false);
        c.onstatechange=this.update;
        if(!this.running)c.resume().catch(this.update);
        for(const [name,mp3] of Object.entries(GAMEDATA.audio)){
            this.samples[name]=c.decodeAudioData(binary(mp3).buffer).catch(error=>{
                console.error('MP3 decode',name,error);return null;
            });
        }
        this.music(this.track);
    }
    toggle(){
        if(this.enabled&&!this.running){this.unlock();return;}
        if(this.enabled){
            this.restore=Object.keys(this.channels).filter(k=>this.channels[k].on);
            for(const ch of Object.values(this.channels))ch.on=false;
        }else{
            for(const k of this.restore||Object.keys(this.channels)){
                const ch=this.channels[k];
                ch.on=true;if(!ch.volume)ch.volume=ch.last;
            }
            this.restore=null;
        }
        this.unlock();
        this.apply();
    }
    async play(name){
        const c=this.ctx;
        if(!this.channels.effects.on||!c)return;
        const buffer=await this.samples[name];if(!buffer)return;
        const node=c.createBufferSource();
        node.buffer=buffer;node.connect(this.outputs.effects);
        node.start(0,0,GAMEDATA.soundLengths[name]);
    }
    // The local MIDI files were rendered by FluidSynth with the SC-55 bank.
    // Keep just one long stereo buffer. Never synthesize notes on the draw thread.
    clip(key){
        const encoded=MUSIC[key];
        if(!encoded)throw Error('Missing local music: '+key);
        if(this.cached?.encoded===encoded)return this.cached.buffer;
        const buffer=this.ctx.decodeAudioData(binary(encoded).buffer);
        this.cached={encoded,buffer};
        return buffer;
    }
    async music(key){
        this.track=key;
        if(!this.ctx)return;
        const id=++this.selection;
        clearTimeout(this.prefetch);
        if(this.source){
            this.source.onended=null;
            this.source.stop();this.source.disconnect();this.source=null;
        }
        if(!key)return;
        try{
            const data=await this.clip(key);
            if(id!==this.selection)return;
            const source=this.source=this.ctx.createBufferSource();
            source.buffer=data;
            source.loop=key.startsWith('balloon');
            source.connect(this.outputs.music);
            source.onended=()=>{
                if(this.selection!==id)return;
                source.disconnect();this.source=null;
                if(key==='introtag')this.music('balloon0');
            };
            source.start();
            if(key==='introtag'){
                this.prefetch=setTimeout(()=>{
                    if(id===this.selection)this.clip('balloon0').catch(()=>{this.cached=null;});
                },Math.max(0,data.duration-3)*1000);
            }
        }catch(error){
            if(id!==this.selection)return;
            this.cached=null;
            console.error('Music playback',key,error);
            this.update();
        }
    }
}
