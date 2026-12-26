import { request, saved, sync } from './menus.js';

const update = () => sync().then(({ error }) => { if (error) console.warn('[patch trainer]', error); });
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('sync', { periodInMinutes: 30 });
  update();
});
chrome.runtime.onStartup.addListener(update);
chrome.alarms.onAlarm.addListener(update);

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'request') { request(msg.path); return; }
  if (msg.type === 'supported') {
    saved().then(({ sha, games }) => reply(sha ? games.some(g => g.path === msg.path) : null));
    return true;
  }
});
