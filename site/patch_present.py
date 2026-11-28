"""Make Archify's Present button open full screen. Run after every deliver:
   python3 site/patch_present.py   (idempotent, also upgrades older patches)"""
import glob
FILES=glob.glob('site/diagrams/*.html')+glob.glob('docs/images/*.html')+glob.glob('diagrams/*.html')
A1="html.setAttribute('data-present', 'true');"
OLD1=A1+" try { var rf = html.requestFullscreen || html.webkitRequestFullscreen; if (rf && !document.fullscreenElement) { var pr = rf.call(html); if (pr && pr.catch) pr.catch(function () {}); } } catch (_) {} /*fs-present*/"
NEW1=A1+" try { var rf = html.requestFullscreen || html.webkitRequestFullscreen; var fb = function () { try { if (window.parent !== window) window.parent.postMessage({ archifyPresent: true }, '*'); } catch (_) {} }; if (rf && !document.fullscreenElement) { var pr = rf.call(html); if (pr && pr.catch) pr.catch(fb); } else if (!rf) fb(); } catch (_) {} /*fs-present*//*fs-parent*/"
A2="html.removeAttribute('data-present');"
EX2=" try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {}"
OLD2=A2+EX2
NEW2=OLD2+" try { if (window.parent !== window) window.parent.postMessage({ archifyPresent: false }, '*'); } catch (_) {}"
A3="btn.addEventListener('click', toggle);"
EX3=" document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && active()) setActive(false); });"
OLD3=A3+EX3
NEW3=OLD3+" window.addEventListener('message', function (e) { if (e.data && e.data.archifyExit && active()) setActive(false); });"
n=0
for f in FILES:
    s=open(f).read()
    if '/*fs-parent*/' in s: continue
    if '/*fs-present*/' in s:
        if not (OLD1 in s and OLD2 in s and OLD3 in s): print('skip',f); continue
        s=s.replace(OLD1,NEW1,1).replace(OLD2,NEW2,1).replace(OLD3,NEW3,1)
    else:
        if not (A1 in s and A2 in s and A3 in s): print('skip',f); continue
        s=s.replace(A1,NEW1,1).replace(A2,NEW2,1).replace(A3,NEW3,1)
    open(f,'w').write(s); n+=1
print('patched',n,'of',len(FILES))
