# requests.py — mini-requests: HTTP 客户端 (纯 Python 自研实现, 宿主桥接同步网络)
# API 对齐 requests: get/post/put/delete/head/patch/Session + Response
# 真实 HTTP 由宿主隐藏模块 __py_http_bridge 完成 (Node: execFileSync curl 同步调用)
import json as _json
import __py_http_bridge as _hb

class RequestException:
    def __init__(self, msg=''):
        self.msg = msg

    def __str__(self):
        return self.msg


class ConnectionError(RequestException):
    pass


class Timeout(RequestException):
    pass


class HTTPError(RequestException):
    pass


class TooManyRedirects(RequestException):
    pass

class Response:
    def __init__(self, status_code, headers_text, text, url, method):
        self.status_code = status_code
        self.url = url
        self.method = method
        self.text = text
        self.headers = {}
        for line in headers_text.split('\n'):
            if ':' in line:
                k, v = line.split(':', 1)
                self.headers[k.strip().lower()] = v.strip()
        self.encoding = self.headers.get('content-type', '')
        self.content = text
        self.ok = 200 <= status_code < 400
        self.elapsed = 0.0
        self.history = []

    def json(self, **kwargs):
        try:
            return _json.loads(self.text)
        except Exception as e:
            raise ValueError('Response.json(): 非 JSON 响应 (' + str(e) + ')')

    def raise_for_status(self):
        if self.status_code >= 400:
            reason = self.headers.get('x-reason', '')
            msg = str(self.status_code) + (' ' + reason if reason else '') + ' Error for url: ' + self.url
            raise HTTPError(msg)
        return self

    def iter_lines(self):
        return iter(self.text.split('\n'))

    def close(self):
        return None

    def __repr__(self):
        return '<Response [' + str(self.status_code) + ']>'


def _do(method, url, headers=None, data=None, jsn=None, params=None, timeout=30, _redirects=0):

    full = str(url)
    if params:
        pairs = list(params.items())
        if pairs:
            q = []
            for k, v in pairs:
                q.append(str(k) + '=' + str(v).replace(' ', '%20').replace('&', '%26').replace('#', '%23'))
            full = full + ('&' if '?' in full else '?') + '&'.join(q)
    body = None
    hdrs = []
    if headers:
        for k, v in headers.items():
            hdrs.append([str(k), str(v)])
    if jsn is not None:
        body = _json.dumps(jsn)
        hdrs.append(['Content-Type', 'application/json'])
    elif data is not None:
        if isinstance(data, dict):
            body = '&'.join(str(k) + '=' + str(v).replace(' ', '%20') for k, v in data.items())
            hdrs.append(['Content-Type', 'application/x-www-form-urlencoded'])
        else:
            body = str(data)
    if 'User-Agent' not in str(headers or ''):
        hdrs.append(['User-Agent', 'samjs-mini-requests/2.31'])
    try:
        status, htext, text = _hb.request(method.upper(), full, hdrs, body, timeout)
    except RequestException:
        raise
    except Exception as e:
        raise ConnectionError('requests: 连接失败 (' + str(e) + ')')
    r = Response(int(status), htext, text, full, method.upper())
    # 自动跟随重定向 (最多 10 次, 对齐 requests 默认)
    if r.status_code in (301, 302, 303, 307, 308) and 'location' in r.headers:
        if _redirects >= 10:
            raise TooManyRedirects('requests: 重定向超过 10 次')
        loc = r.headers['location']
        if loc.startswith('/'):
            slash = full.find('/', full.find('//') + 2)
            loc = full[:slash] + loc if slash > 0 else loc
        return _do('GET' if r.status_code in (301, 302, 303) else method.upper(), loc,
                   headers=headers, data=None, jsn=None, params=None,
                   timeout=timeout, _redirects=_redirects + 1)
    return r


def get(url, params=None, headers=None, timeout=30):
    return _do('get', url, headers=headers, params=params, timeout=timeout)


def post(url, data=None, json=None, headers=None, params=None, timeout=30):
    return _do('post', url, headers=headers, data=data, jsn=json, params=params, timeout=timeout)


def put(url, data=None, json=None, headers=None, timeout=30):
    return _do('put', url, headers=headers, data=data, jsn=json, timeout=timeout)


def patch(url, data=None, json=None, headers=None, timeout=30):
    return _do('patch', url, headers=headers, data=data, jsn=json, timeout=timeout)


def delete(url, headers=None, timeout=30):
    return _do('delete', url, headers=headers, timeout=timeout)


def head(url, headers=None, timeout=30):
    return _do('head', url, headers=headers, timeout=timeout)


def options(url, headers=None, timeout=30):
    return _do('options', url, headers=headers, timeout=timeout)


class Session:
    def __init__(self):
        self.headers = {}
        self.cookies = {}

    def request(self, method, url, **kwargs):
        headers = dict(self.headers)
        if 'headers' in kwargs and kwargs['headers']:
            headers.update(kwargs['headers'])
        kwargs['headers'] = headers
        r = _do(method, url, **kwargs)
        sc = r.headers.get('set-cookie', '')
        if sc:
            kv = sc.split(';')[0]
            if '=' in kv:
                k, v = kv.split('=', 1)
                self.cookies[k.strip()] = v.strip()
        return r

    def get(self, url, **kwargs):
        return self.request('get', url, **kwargs)

    def post(self, url, **kwargs):
        return self.request('post', url, **kwargs)

    def put(self, url, **kwargs):
        return self.request('put', url, **kwargs)

    def delete(self, url, **kwargs):
        return self.request('delete', url, **kwargs)

    def close(self):
        return None

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False
