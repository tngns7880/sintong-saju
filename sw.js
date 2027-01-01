/* 신통선생방통사주 Service Worker — 오프라인 우선 캐시
 * · 설치 시 정적 자산 전부를 미리 캐시(precache)
 * · 동일 출처 GET 요청은 cache-first + 네트워크 폴백
 * · CACHE_VERSION을 바꾸면 activate에서 이전 버전 캐시를 자동 정리
 * · 외부 API·외부 도메인 요청은 다루지 않는다(앱 자체도 외부 요청 0건)
 */
'use strict';

var CACHE_VERSION = 'v3';
var CACHE_PREFIX = 'shintong-saju-';
var CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

var PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './saju-engine.js',
  './data/saju-bundle.js',
  './manifest.webmanifest',
  './pages.css',
  './privacy.html',
  './terms.html',
  './contact.html',
  './guide/',
  './guide/index.html',
  './guide/2027-jeongminyeon.html',
  './guide/ohaeng-basics.html',
  './guide/cheongan-jiji.html',
  './guide/gunghap-guide.html',
  './guide/saju-faq.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

/* ---- 설치: 모든 정적 자산을 미리 받아 둔다 ---- */
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE_URLS.map(function (url) {
        return new Request(url, { cache: 'reload' });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

/* ---- 활성화: 이전 버전 캐시 자동 정리 + 바로 제어 ---- */
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME;
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

/* ---- 가져오기: 동일 출처 GET → cache-first, 없으면 네트워크 후 캐시에 저장 ---- */
self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;          // 외부 도메인은 그대로 통과
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;

      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      }).catch(function () {
        /* 오프라인이고 캐시에도 없을 때: 페이지 열기 요청이면 index.html로 폴백 */
        if (req.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return Response.error();
      });
    })
  );
});
