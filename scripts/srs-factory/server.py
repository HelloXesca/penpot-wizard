#!/usr/bin/env python3
"""Progress page, this computer only: http://localhost:5190"""
import http.server,os,re,subprocess,sys,json,logs,off,chat
from paths import HERE as D,REPO
PORT=int(os.environ.get('SRS_FACTORY_PORT') or 5190)
HOSTS={f'localhost:{PORT}',f'127.0.0.1:{PORT}'}
class H(http.server.BaseHTTPRequestHandler):
    timeout=10
    def end_headers(s):chat.guard(s);super().end_headers()
    def send_file(s,b,c):
        """A picture or a video. Browsers ask for parts of a video: one range of bytes."""
        n,k,part=len(b),200,None
        m=re.fullmatch(r'bytes=(\d{0,18})-(\d{0,18})',s.headers.get('Range',''))
        if m and any(m.groups()):
            a,z=m.groups()
            start,end=(int(a),min(int(z or n),n-1)) if a else (max(n-int(z),0),n-1)
            if not (a and z and int(z)<start):
                k,part=(206,f'bytes {start}-{end}/{n}') if start<=end else (416,f'bytes */{n}')
                b=b[start:end+1] if k==206 else b''
        s.send_response(k);s.send_header('Content-Type',c);s.send_header('Cache-Control','no-store');s.send_header('Accept-Ranges','bytes');s.send_header('Content-Length',str(len(b)))
        if part:s.send_header('Content-Range',part)
        # A paused video stops reading, so a file gets more time than the 10 s of a request.
        s.connection.settimeout(600)
        try:s.end_headers();s.wfile.write(b)
        except OSError:s.close_connection=True
    def do_POST(s):chat.post(s,HOSTS)
    def do_GET(s):
        # Another website must not reach this page through a name that points to this computer.
        if s.headers.get('Host') not in HOSTS:b,c,k=b'Forbidden','text/plain',403
        elif s.path.partition('?')[0] in chat.PATHS:return chat.get(s)
        elif s.path=='/':b,c,k=open(D+'/index.html','rb').read(),'text/html; charset=utf-8',200
        elif s.path=='/icon.svg':b,c,k=open(REPO+'/public/icon.svg','rb').read(),'image/svg+xml',200
        elif s.path=='/off':b,c,k=open(D+'/off.html','rb').read(),'text/html; charset=utf-8',200
        elif s.path=='/done':b,c,k=open(D+'/done.html','rb').read(),'text/html; charset=utf-8',200
        elif s.path in('/off-data','/done-data'):
            try:b,c,k=json.dumps(off.finished() if s.path=='/done-data' else off.collect()).encode(),'application/json',200
            except Exception:b,c,k=b'[]','application/json',500
        elif s.path.startswith('/shots/'):
            try:f=off.picture(s.path[7:])
            except OSError:b,c,k=b'Not found','text/plain',404
            else:return s.send_file(f,off.TYPES[os.path.splitext(s.path)[1]])
        elif s.path=='/logs':
            try:b,c,k=json.dumps(logs.collect()).encode(),'application/json',200
            except Exception:b,c,k=b'{}','application/json',500
        elif s.path=='/data':
            r=subprocess.run([sys.executable,D+'/status.py','--json'],capture_output=True);b,c,k=(r.stdout,'application/json',200) if r.returncode==0 else (b'{}','application/json',500)
        else:b,c,k=b'Not found','text/plain',404
        s.send_response(k);s.send_header('Content-Type',c);s.send_header('Cache-Control','no-store');s.end_headers();s.wfile.write(b)
    def log_message(s,*a):pass
http.server.ThreadingHTTPServer(('127.0.0.1',PORT),H).serve_forever()
