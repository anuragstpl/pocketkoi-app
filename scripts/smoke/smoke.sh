#!/usr/bin/env bash
# Smoke test on an emulator: the pond, feeding, the koi list, a day of growing (clock moved
# on), breeding and keeping two fry, the shop and the book, back to the pond.
PKG=com.anuragstpl.pocketkoi
source "$(dirname "$0")/${SMOKE_HEAD:-head.sh}"
shot 01-pond
connect
js "JSON.stringify({banner: getComputedStyle(document.documentElement).getPropertyValue('--banner'), top: getComputedStyle(document.documentElement).getPropertyValue('--top'), text: __g.text().slice(0,80), gl: !!document.createElement('canvas').getContext('webgl2')})"
js "__g.feed()"
shot 02-feeding
js "(async()=>{ __g.go.koi(); await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,200) })()"
shot 03-koi
js "__g.grow(30)"
js "(async()=>{ __g.go.breed(); await new Promise(r=>setTimeout(r,1500)); document.querySelector('[id^=pick-]').click(); await new Promise(r=>setTimeout(r,600)); const ps=[...document.querySelectorAll('[id^=pick-]')]; ps[ps.length-1].click(); await new Promise(r=>setTimeout(r,600)); document.querySelector('#btn-spawn').click(); await new Promise(r=>setTimeout(r,2000)); return __g.text().slice(0,200) })()"
shot 04-spawn
js "(async()=>{ document.querySelector('#fry-0').click(); await new Promise(r=>setTimeout(r,300)); document.querySelector('#fry-1').click(); await new Promise(r=>setTimeout(r,300)); document.querySelector('#btn-keep').click(); await new Promise(r=>setTimeout(r,2500)); for(let i=0;i<4;i++){ const b=document.querySelector('.sheet-wrap .btn'); if(b) b.click(); await new Promise(r=>setTimeout(r,700)); } return __g.text().slice(0,160) })()"
js "(async()=>{ __g.go.shop(); await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,200) })()"
shot 05-shop
js "(async()=>{ __g.go.book(); await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,120) })()"
shot 06-book
js "(async()=>{ __g.go.pond(); await new Promise(r=>setTimeout(r,4000)); return __g.text().slice(0,160) })()"
shot 07-pond
finish
