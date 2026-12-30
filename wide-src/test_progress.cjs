// Runs in the separate muted test profile selected by web_browser.cjs.
const assert=require('node:assert/strict');
module.exports=async({send,js,sleep,shot})=>{
    async function until(expression){
        for(let i=0;i<100;i++){
            await sleep(140);
            if(await js(expression))return;
        }
        throw Error('Timed out waiting for '+expression);
    }
    async function reload(hash){
        await js('window.oldPage=true;location.hash='+JSON.stringify(hash));
        await send('Page.reload');
        await until("!window.oldPage && typeof mode==='string' && ['menu','play'].includes(mode)");
    }
    const enabled=()=>js("Array.from(document.querySelectorAll('#choices button:enabled'),b=>Number(b.textContent))");
    const first=async()=>{
        await js("$('choices').children[0].click();input('Enter')");
        await until("mode==='play' && game.number===1");
    };
    await js("localStorage.removeItem('pop3d.progress')");
    await reload('#menu');
    await js("document.querySelector('[data-menu=levels]').click()");
    await until("$('levels').open");
    assert.deepEqual(await enabled(),[1]);
    await shot('locked');
    await js("$('choices').children[1].click();changeLevel(2);play(87)");
    assert(await js("mode==='menu' && $('levels').open && !game && !transition"));
    await reload('#87');
    assert(await js("mode==='menu' && $('levels').open && !game"));
    assert.deepEqual(await enabled(),[1]);
    await first();
    await js("game.tick(ENTRY*FRAME);game.move('left');game.tick(3*FRAME);game.move('jump');game.tick(15*FRAME)");
    assert.equal(await js("game.state"),'fall');
    await js("game.tick(80*FRAME)");
    assert(await js("game.number===1 && highest===1 && !localStorage.getItem('pop3d.progress')"));
    await js("input('KeyN');input('KeyL')");
    assert.deepEqual(await enabled(),[1]);
    await js("$('levels').close();game.holdJump=true;game.tick(210*FRAME)");
    assert(await js("transition.number===2 && highest===2 && localStorage.getItem('pop3d.progress')==='2'"));
    await js("input('Enter')");
    await until("game?.number===2");
    await js("input('KeyL')");
    assert.deepEqual(await enabled(),[1,2]);
    await shot('unlocked');
    await reload('#3');
    assert.deepEqual(await enabled(),[1,2]);
    assert(await js("mode==='menu' && $('levels').open"));
    await first();
    await js("game.holdJump=true;game.tick(210*FRAME)");
    assert(await js("highest===2 && transition.number===2"));
    await reload('#2');
    assert(await js('game?.number===2 && highest===2'));
    await js("game.finish(false);input('KeyL')");
    assert.deepEqual(await enabled(),[1,2]);
    await js("$('levels').close();play(1,false,false,{level:GAMEDATA.levels[1],title:'Copy'});game.finish(true)");
    assert.deepEqual(await enabled(),[1,2]);
    assert.equal(await js("localStorage.getItem('pop3d.progress')"),'2');
    await js("localStorage.setItem('pop3d.progress','86')");
    await reload('#86');
    await js("game.finish(true);input('Enter')");
    await until("game?.number===87");
    assert.equal(await js("localStorage.getItem('pop3d.progress')"),'87');
    await js('game.finish(true)');
    assert(await js("mode==='page' && highest===87"));
    console.log('Campaign locks, defeat, retry, victory, replay, reload, URL, custom and final levels OK');
};
