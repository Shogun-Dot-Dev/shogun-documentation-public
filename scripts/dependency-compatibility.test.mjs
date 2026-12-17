import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import WebSocket from 'ws';

const require=createRequire(import.meta.url);
const sockjs=require('sockjs');

test('the documentation selector consumers share the patched parser', () => {
  const parser = require.resolve('css-what');
  assert.equal(require('css-what/package.json').version, '8.1.0');
  for (const consumer of ['css-select', 'cheerio-select', 'svgo']) {
    const fromConsumer = createRequire(require.resolve(consumer));
    assert.equal(fromConsumer.resolve('css-what'), parser);
    if (consumer !== 'css-select') {
      const fromSelect = createRequire(fromConsumer.resolve('css-select'));
      assert.equal(fromSelect.resolve('css-what'), parser);
    }
  }
});

test('documentation headings and SVG selectors still match with literal punctuation', () => {
  const {parse, stringify} = require('css-what');
  const selector = '#guide\\:install > .step:not(.hidden)';
  const ast = parse(selector);
  assert.deepEqual(parse(stringify(ast)), ast);
  const $ = require('cheerio').load('<section id="guide:install"><h2 class="step">Start</h2><p class="step hidden">Extra</p></section>');
  assert.equal($(selector).text(), 'Start');
  const svg = require('svgo').optimize(
    '<svg xmlns="http://www.w3.org/2000/svg"><style>.mark{fill:red}</style><path class="mark" d="M0 0h4v4H0z"/></svg>',
    {plugins: ['inlineStyles']},
  ).data;
  assert.match(svg, /<path[^>]+style="fill:\s*red/);
});

test('development SockJS transport still exchanges messages with the patched WebSocket driver', {timeout:10000}, async t => {
  const server=createServer();
  const sockets=new Set();
  server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
  const transport=sockjs.createServer({log(){}});
  transport.on('connection',connection=>connection.on('data',message=>connection.write(message)));
  transport.installHandlers(server,{prefix:'/fixture'});
  let client;
  t.after(async()=>{
    client?.close();
    for(const socket of sockets)socket.destroy();
    await new Promise(resolve=>server.close(resolve));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  client=new WebSocket(`ws://127.0.0.1:${server.address().port}/fixture/000/local-session/websocket`);
  const messages=[];
  client.addEventListener('message',event=>messages.push(event.data));
  await once(client,'open');
  const waitFor=async predicate=>{
    for(let i=0;i<200;i++){if(predicate())return;await delay(10);}
    assert.fail('Local SockJS exchange did not complete');
  };
  await waitFor(()=>messages.includes('o'));
  const text='documentation development transport ✓';
  client.send(JSON.stringify([text]));
  await waitFor(()=>messages.some(message=>message.startsWith('a')));
  assert.deepEqual(JSON.parse(messages.find(message=>message.startsWith('a')).slice(1)),[text]);
  assert.equal(client.readyState,WebSocket.OPEN);
});
