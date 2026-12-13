import pathlib
r=pathlib.Path(__file__).parent
logic=(r/'src/logic.js').read_text()
(r/'index.html').write_text((r/'src/app.html').read_text().replace('/*LOGIC*/',logic,1))
(r/'apps-script').mkdir(exist_ok=True)
(r/'apps-script/Code.gs').write_text((r/'src/server.gs').read_text().replace('/*LOGIC*/',logic,1))
print('built')
