# matplotlib.py — mini-matplotlib: 2D 绘图 (纯 Python 自研实现)
# API 对齐 matplotlib.pyplot: plot/scatter/bar/hist/title/xlabel/ylabel/legend/grid/
# figure/show/savefig/close/axhline/axvline
# 双后端: savefig 返回 SVG 字符串(真实矢量图), show 输出 ASCII 终端图
import math
import random as _random

_PALETTE = ['#4c78a8', '#f58518', '#e45756', '#72b7b2', '#54a24b', '#eeca3b', '#b279a2', '#ff9da6']

_fmt_colors = {'r': '#d62728', 'g': '#2ca02c', 'b': '#1f77b4', 'k': '#333333',
               'c': '#17becf', 'm': '#9467bd', 'y': '#bcbd22', 'w': '#ffffff'}
_fmt_markers = {'o': 'circle', 's': 'square', '^': 'triangle', '*': 'star', '+': 'cross', 'x': 'xmark', '.': 'dot', 'D': 'diamond', 'd': 'diamond'}
_line_styles = {'-': 'solid', '--': 'dashed', ':': 'dotted', '-.': 'dashdot'}


def _parse_fmt(fmt):
    color = None
    marker = None
    line = None
    if fmt:
        for ch in fmt:
            if ch in _fmt_colors:
                color = _fmt_colors[ch]
            elif ch in _fmt_markers:
                marker = _fmt_markers[ch]
            elif ch in _line_styles:
                line = _line_styles[ch]
    return color, marker, line


class _Series:
    def __init__(self, kind, x, y=None, color=None, marker=None, line=None, label=None, width=None, bins=None):
        self.kind = kind
        self.x = x
        self.y = y
        self.color = color
        self.marker = marker
        self.line = line
        self.label = label
        self.width = width
        self.bins = bins


_state = {
    'series': [],
    'title': '',
    'xlabel': '',
    'ylabel': '',
    'legend': False,
    'grid': False,
    'fig_no': 0,
    'color_i': 0,
    'hlines': [],
    'vlines': [],
    'figsize': (6.4, 4.0),
}


def _next_color():
    c = _PALETTE[_state['color_i'] % len(_PALETTE)]
    _state['color_i'] += 1
    return c


# 模块级虚拟文件注册表: savefig(path) 的 SVG 落在此处 (引擎无真实文件系统)
_saved_files = {}


def get_saved(path):
    return _saved_files.get(str(path))


def _reset():
    _state['series'] = []
    _state['title'] = ''
    _state['xlabel'] = ''
    _state['ylabel'] = ''
    _state['legend'] = False
    _state['grid'] = False
    _state['hlines'] = []
    _state['vlines'] = []
    _state['color_i'] = 0


def figure(figsize=None):
    _reset()
    if figsize:
        _state['figsize'] = figsize
    return None


def close():
    _reset()
    return None


def title(t):
    _state['title'] = str(t)
    return None


def xlabel(t):
    _state['xlabel'] = str(t)
    return None


def ylabel(t):
    _state['ylabel'] = str(t)
    return None


def legend():
    _state['legend'] = True
    return None


def grid(b=True):
    _state['grid'] = bool(b)
    return None


def axhline(y, color=None):
    _state['hlines'].append((float(y), color or '#888888'))
    return None


def axvline(x, color=None):
    _state['vlines'].append((float(x), color or '#888888'))
    return None


def plot(x, y=None, fmt='', label=None, color=None, marker=None):
    if y is None:
        y = x
        x = list(range(len(y)))
    color2, marker2, line2 = _parse_fmt(fmt)
    s = _Series('line', [float(v) for v in x], [float(v) for v in y],
                color or color2 or _next_color(), marker or marker2 or 'circle', line2 or 'solid', label)
    _state['series'].append(s)
    return None


def scatter(x, y, fmt='', label=None, color=None, marker=None):
    color2, marker2, line2 = _parse_fmt(fmt)
    s = _Series('scatter', [float(v) for v in x], [float(v) for v in y],
                color or color2 or _next_color(), marker or marker2 or 'circle', None, label)
    _state['series'].append(s)
    return None


def bar(x, height, width=0.8, label=None, color=None):
    s = _Series('bar', [float(v) for v in x], [float(v) for v in height],
                color or _next_color(), None, None, label, float(width))
    _state['series'].append(s)
    return None


def hist(data, bins=10, label=None, color=None):
    data = [float(v) for v in data]
    lo = min(data)
    hi = max(data)
    if hi == lo:
        hi = lo + 1.0
    w = (hi - lo) / bins
    counts = [0] * bins
    for v in data:
        b = int((v - lo) / w)
        if b >= bins:
            b = bins - 1
        counts[b] += 1
    centers = [lo + w * (i + 0.5) for i in range(bins)]
    s = _Series('bar', centers, [float(c) for c in counts], color or _next_color(), None, None, label, w * 0.9)
    _state['series'].append(s)
    return None


def _collect_bounds():
    lo_x = None
    hi_x = None
    lo_y = None
    hi_y = None
    for s in _state['series']:
        if s.kind == 'hist':
            continue
        for v in s.x:
            if lo_x is None or v < lo_x:
                lo_x = v
            if hi_x is None or v > hi_x:
                hi_x = v
        if s.y:
            for v in s.y:
                if lo_y is None or v < lo_y:
                    lo_y = v
                if hi_y is None or v > hi_y:
                    hi_y = v
    for s in _state['series']:
        if s.kind == 'bar':
            for v in s.x:
                if lo_x is None or v < lo_x:
                    lo_x = v
                if hi_x is None or v > hi_x:
                    hi_x = v
            for v in s.y:
                if lo_y is None or v < lo_y:
                    lo_y = v
                if hi_y is None or v > hi_y:
                    hi_y = v
        elif s.kind == 'hist':
            if lo_y is None or 0 < lo_y:
                lo_y = 0.0
    for h in _state['hlines']:
        if lo_y is None or h[0] < lo_y:
            lo_y = h[0]
        if hi_y is None or h[0] > hi_y:
            hi_y = h[0]
    for v in _state['vlines']:
        if lo_x is None or v[0] < lo_x:
            lo_x = v[0]
        if hi_x is None or v[0] > hi_x:
            hi_x = v[0]
    if lo_x is None:
        lo_x, hi_x = 0.0, 1.0
    if lo_y is None:
        lo_y, hi_y = 0.0, 1.0
    if hi_x == lo_x:
        hi_x = lo_x + 1.0
    if hi_y == lo_y:
        hi_y = lo_y + 1.0
    pad_x = (hi_x - lo_x) * 0.05
    pad_y = (hi_y - lo_y) * 0.08
    return lo_x - pad_x, hi_x + pad_x, lo_y - pad_y, hi_y + pad_y


def _nice_ticks(lo, hi, n=5):
    span = hi - lo
    step = span / n
    mag = 10 ** math.floor(math.log10(step)) if step > 0 else 1.0
    for mult in (1.0, 2.0, 2.5, 5.0, 10.0):
        s = mag * mult
        if span / s <= n:
            break
    start = math.ceil(lo / s) * s
    ticks = []
    v = start
    while v <= hi + 1e-12:
        ticks.append(round(v, 10))
        v += s
    return ticks


def _fmt_num(v):
    if v == int(v) and abs(v) < 1e15:
        return str(int(v))
    return ('%.4g' % v)


def _esc(t):
    return (str(t).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;'))


def savefig(path=None, dpi=None):
    """渲染 SVG (真实矢量图); path 给定时同时注册为虚拟文件"""
    W = 640
    H = 400
    ml = 56
    mr = 16
    mt = 40
    mb = 48
    x0, x1, y0, y1 = _collect_bounds()
    pw = W - ml - mr
    ph = H - mt - mb

    def px(vx):
        return ml + (vx - x0) / (x1 - x0) * pw

    def py(vy):
        return mt + (1.0 - (vy - y0) / (y1 - y0)) * ph

    parts = []
    parts.append('<svg xmlns="http://www.w3.org/2000/svg" width="' + str(W) + '" height="' + str(H) + '" viewBox="0 0 ' + str(W) + ' ' + str(H) + '">')
    parts.append('<rect width="100%" height="100%" fill="white"/>')
    # 网格
    if _state['grid']:
        for t in _nice_ticks(y0, y1):
            yy = py(t)
            parts.append('<line x1="' + str(ml) + '" y1="' + ('%.1f' % yy) + '" x2="' + str(W - mr) + '" y2="' + ('%.1f' % yy) + '" stroke="#e8e8e8" stroke-width="1"/>')
        for t in _nice_ticks(x0, x1):
            xx = px(t)
            parts.append('<line x1="' + ('%.1f' % xx) + '" y1="' + str(mt) + '" x2="' + ('%.1f' % xx) + '" y2="' + str(H - mb) + '" stroke="#e8e8e8" stroke-width="1"/>')
    # 坐标轴
    parts.append('<line x1="' + str(ml) + '" y1="' + str(H - mb) + '" x2="' + str(W - mr) + '" y2="' + str(H - mb) + '" stroke="#333" stroke-width="1.2"/>')
    parts.append('<line x1="' + str(ml) + '" y1="' + str(mt) + '" x2="' + str(ml) + '" y2="' + str(H - mb) + '" stroke="#333" stroke-width="1.2"/>')
    # 刻度
    for t in _nice_ticks(y0, y1):
        yy = py(t)
        parts.append('<line x1="' + str(ml - 5) + '" y1="' + ('%.1f' % yy) + '" x2="' + str(ml) + '" y2="' + ('%.1f' % yy) + '" stroke="#333"/>')
        parts.append('<text x="' + str(ml - 8) + '" y="' + ('%.1f' % (yy + 4)) + '" font-size="11" text-anchor="end" fill="#333">' + _esc(_fmt_num(t)) + '</text>')
    for t in _nice_ticks(x0, x1):
        xx = px(t)
        parts.append('<line x1="' + ('%.1f' % xx) + '" y1="' + str(H - mb) + '" x2="' + ('%.1f' % xx) + '" y2="' + str(H - mb + 5) + '" stroke="#333"/>')
        parts.append('<text x="' + ('%.1f' % xx) + '" y="' + str(H - mb + 18) + '" font-size="11" text-anchor="middle" fill="#333">' + _esc(_fmt_num(t)) + '</text>')
    # 参考线
    for h in _state['hlines']:
        yy = py(h[0])
        parts.append('<line x1="' + str(ml) + '" y1="' + ('%.1f' % yy) + '" x2="' + str(W - mr) + '" y2="' + ('%.1f' % yy) + '" stroke="' + h[1] + '" stroke-dasharray="5,4"/>')
    for v in _state['vlines']:
        xx = px(v[0])
        parts.append('<line x1="' + ('%.1f' % xx) + '" y1="' + str(mt) + '" x2="' + ('%.1f' % xx) + '" y2="' + str(H - mb) + '" stroke="' + v[1] + '" stroke-dasharray="5,4"/>')
    # 数据系列
    for s in _state['series']:
        if s.kind == 'line':
            pts = []
            for i in range(len(s.x)):
                pts.append('%.1f,%.1f' % (px(s.x[i]), py(s.y[i])))
            dash = ''
            if s.line == 'dashed':
                dash = ' stroke-dasharray="7,4"'
            elif s.line == 'dotted':
                dash = ' stroke-dasharray="2,4"'
            elif s.line == 'dashdot':
                dash = ' stroke-dasharray="7,3,2,3"'
            parts.append('<polyline points="' + ' '.join(pts) + '" fill="none" stroke="' + s.color + '" stroke-width="2"' + dash + '/>')
            for i in range(len(s.x)):
                cx = px(s.x[i])
                cy = py(s.y[i])
                if s.marker == 'circle':
                    parts.append('<circle cx="' + ('%.1f' % cx) + '" cy="' + ('%.1f' % cy) + '" r="3.2" fill="' + s.color + '"/>')
                elif s.marker == 'square':
                    parts.append('<rect x="' + ('%.1f' % (cx - 3)) + '" y="' + ('%.1f' % (cy - 3)) + '" width="6" height="6" fill="' + s.color + '"/>')
                elif s.marker == 'triangle':
                    parts.append('<polygon points="' + ('%.1f,%.1f %.1f,%.1f %.1f,%.1f' % (cx, cy - 4, cx - 3.6, cy + 2.8, cx + 3.6, cy + 2.8)) + '" fill="' + s.color + '"/>')
                elif s.marker == 'diamond':
                    parts.append('<polygon points="' + ('%.1f,%.1f %.1f,%.1f %.1f,%.1f %.1f,%.1f' % (cx, cy - 4.4, cx + 4.4, cy, cx, cy + 4.4, cx - 4.4, cy)) + '" fill="' + s.color + '"/>')
                elif s.marker in ('cross', 'xmark'):
                    parts.append('<path d="M ' + ('%.1f' % (cx - 3.4)) + ' ' + ('%.1f' % cy) + ' H ' + ('%.1f' % (cx + 3.4)) + ' M ' + ('%.1f' % cx) + ' ' + ('%.1f' % (cy - 3.4)) + ' V ' + ('%.1f' % (cy + 3.4)) + '" stroke="' + s.color + '" stroke-width="1.8"/>')
                elif s.marker == 'star':
                    parts.append('<text x="' + ('%.1f' % cx) + '" y="' + ('%.1f' % (cy + 4)) + '" font-size="12" text-anchor="middle" fill="' + s.color + '">★</text>')
        elif s.kind == 'scatter':
            for i in range(len(s.x)):
                cx = px(s.x[i])
                cy = py(s.y[i])
                parts.append('<circle cx="' + ('%.1f' % cx) + '" cy="' + ('%.1f' % cy) + '" r="4" fill="' + s.color + '" fill-opacity="0.85"/>')
        elif s.kind == 'bar':
            for i in range(len(s.x)):
                cx0 = px(s.x[i] - s.width / 2)
                cx1 = px(s.x[i] + s.width / 2)
                yv = py(s.y[i])
                ybase = py(max(0.0, y0))
                if yv < ybase:
                    yv, ybase = ybase, yv
                parts.append('<rect x="' + ('%.1f' % cx0) + '" y="' + ('%.1f' % yv) + '" width="' + ('%.1f' % max(1, cx1 - cx0)) + '" height="' + ('%.1f' % max(1, ybase - yv)) + '" fill="' + s.color + '" fill-opacity="0.9"/>')
    # 图例
    if _state['legend']:
        items = []
        for s in _state['series']:
            if s.label:
                items.append(s)
        if items:
            lx = W - mr - 150
            ly = mt + 10
            ih = 18
            bw = 148
            bh = ih * len(items) + 8
            parts.append('<rect x="' + str(lx) + '" y="' + str(ly) + '" width="' + str(bw) + '" height="' + str(bh) + '" fill="white" stroke="#cccccc" rx="3"/>')
            for i, s in enumerate(items):
                yy = ly + 8 + i * ih + 5
                if s.kind == 'bar':
                    parts.append('<rect x="' + str(lx + 8) + '" y="' + str(yy - 6) + '" width="12" height="10" fill="' + s.color + '"/>')
                else:
                    parts.append('<line x1="' + str(lx + 8) + '" y1="' + str(yy) + '" x2="' + str(lx + 22) + '" y2="' + str(yy) + '" stroke="' + s.color + '" stroke-width="2"/>')
                parts.append('<text x="' + str(lx + 28) + '" y="' + str(yy + 4) + '" font-size="11" fill="#333">' + _esc(s.label) + '</text>')
    # 标题与轴名
    if _state['title']:
        parts.append('<text x="' + str(W / 2) + '" y="' + str(24) + '" font-size="15" text-anchor="middle" fill="#222">' + _esc(_state['title']) + '</text>')
    if _state['xlabel']:
        parts.append('<text x="' + str((ml + W - mr) / 2) + '" y="' + str(H - 8) + '" font-size="12" text-anchor="middle" fill="#333">' + _esc(_state['xlabel']) + '</text>')
    if _state['ylabel']:
        parts.append('<text x="' + str(14) + '" y="' + str((mt + H - mb) / 2) + '" font-size="12" text-anchor="middle" fill="#333" transform="rotate(-90 14 ' + str((mt + H - mb) / 2) + ')">' + _esc(_state['ylabel']) + '</text>')
    parts.append('</svg>')
    svg = '\n'.join(parts)
    if path:
        _saved_files[str(path)] = svg
    return svg


def _ascii_render(width=72, height=20):
    x0, x1, y0, y1 = _collect_bounds()
    canvas = [[' '] * width for _ in range(height)]
    chars = 'xo*#@+sd'

    def gx(vx):
        return int((vx - x0) / (x1 - x0) * (width - 1))

    def gy(vy):
        return int((1.0 - (vy - y0) / (y1 - y0)) * (height - 1))

    for si, s in enumerate(_state['series']):
        ch = chars[si % len(chars)]
        if s.kind in ('line', 'scatter'):
            pts = []
            for i in range(len(s.x)):
                X = gx(s.x[i])
                Y = gy(s.y[i])
                if 0 <= X < width and 0 <= Y < height:
                    canvas[Y][X] = ch
                    pts.append((X, Y))
            if s.kind == 'line':
                pts.sort()
                for k in range(len(pts) - 1):
                    xa, ya = pts[k]
                    xb, yb = pts[k + 1]
                    if xb == xa + 1 and ya == yb:
                        continue
                    steps = max(abs(xb - xa), abs(yb - ya))
                    for t in range(1, steps):
                        X = xa + int(round((xb - xa) * t / steps))
                        Y = ya + int(round((yb - ya) * t / steps))
                        if 0 <= X < width and 0 <= Y < height and canvas[Y][X] == ' ':
                            canvas[Y][X] = '-'
        elif s.kind == 'bar':
            ybase = gy(max(0.0, y0))
            for i in range(len(s.x)):
                X = gx(s.x[i])
                Y = gy(s.y[i])
                if not (0 <= X < width):
                    continue
                a = min(Y, ybase)
                b = max(Y, ybase)
                for Y2 in range(a, b + 1):
                    if 0 <= Y2 < height:
                        canvas[Y2][X] = ch
    lines = []
    for row in canvas:
        lines.append(''.join(row))
    head = []
    if _state['title']:
        head.append('  ' + _state['title'])
    body = '\n'.join(head + lines)
    tail = []
    if _state['xlabel']:
        tail.append('  x: ' + _state['xlabel'] + ('   y: ' + _state['ylabel'] if _state['ylabel'] else ''))
    items = [s.label for s in _state['series'] if s.label]
    if items:
        tail.append('  图例: ' + '  '.join(items))
    return body + ('\n' + '\n'.join(tail) if tail else '')


def show():
    print(_ascii_render())
    return None
