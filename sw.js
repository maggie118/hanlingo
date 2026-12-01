"use strict";

const CACHE_NAME = "hanlingo-patterns-v78";
const APP_SHELL = [
  "./",
  "./index.html",
  "./today.html",
  "./day.html",
  "./review-block.html",
  "./library.html",
  "./scenarios.html",
  "./review.html",
  "./about.html",
  "./subscribe.html",
  "./pricing.html",
  "./refund.html",
  "./css/site.css",
  "./js/app.js",
  "./manifest.json",
  "./patterns.json",
  "./course-plan.json",
  "./scenarios.json",
  "./logo.png",
  "./logo.svg",
  "./hanlingo-og-image.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith("hanlingo-patterns-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return (await caches.match(request)) || (await caches.match("./index.html"));
      }
    })());
    return;
  }

  /* 数据文件与样式表走网络优先：改了 JSON / CSS 立刻生效，断网时回退缓存。
     旧版 CSS 走缓存优先，导致改样式后老访客第一次打开是旧样式。 */
  if (url.pathname.endsWith(".json") || url.pathname.endsWith(".css")) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return (await caches.match(request)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && url.pathname.startsWith(new URL("./", self.registration.scope).pathname)) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientsList) {
      if (client.url.includes("today.html") && "focus" in client) return client.focus();
    }
    if (clientsList.length && "focus" in clientsList[0]) return clientsList[0].focus();
    return self.clients.openWindow("./today.html");
  })());
});
