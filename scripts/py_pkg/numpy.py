# numpy.py — mini-numpy: N 维数组 + 广播 + 线性代数 (纯 Python 自研实现, 无 autograd)
# API 对齐 numpy 核心: array/zeros/ones/eye/arange/linspace/reshape/T/@/sum/mean/argmax...
import math
import random as _random

# ---------- 形状工具 ----------

def _prod(shape):
    n = 1
    for s in shape:
        n *= s
    return n

def _num(x):
    if isinstance(x, list):
        subs = []
        for y in x:
            subs.append(_num(y))
        sh = [0]
        if len(subs) > 0:
            sh = subs[0][1]
        flat = []
        for sf in subs:
            flat = flat + sf[0]
        return flat, [len(subs)] + sh
    return [x * 1.0], []

def _strides(shape):
    st = [1] * len(shape)
    k = len(shape) - 2
    while k >= 0:
        st[k] = st[k + 1] * shape[k + 1]
        k -= 1
    return st

def _pad(shape, rank):
    return [1] * (rank - len(shape)) + shape

def _map2(af, ashape, bf, bshape, fn):
    r = len(ashape)
    if len(bshape) > r:
        r = len(bshape)
    A = _pad(ashape, r)
    B = _pad(bshape, r)
    osh = _bshape(ashape, bshape)
    ost = _strides(osh)
    ast = _strides(A)
    bst = _strides(B)
    out = []
    total = _prod(osh)
    for o in range(total):
        ai = 0
        bi = 0
        for d in range(r):
            if osh[d] == 1:
                continue
            k = (o // ost[d]) % osh[d]
            if A[d] != 1:
                ai = ai + k * ast[d]
            if B[d] != 1:
                bi = bi + k * bst[d]
        out.append(fn(af[ai], bf[bi]))
    return out, osh

def _bshape(ashape, bshape):
    r = len(ashape)
    if len(bshape) > r:
        r = len(bshape)
    A = _pad(ashape, r)
    B = _pad(bshape, r)
    out = []
    for d in range(r):
        da = A[d]
        db = B[d]
        if da != db and da != 1 and db != 1:
            raise ValueError('operands could not be broadcast together: ' + str(ashape) + ' ' + str(bshape))
        if da != 1:
            out.append(da)
        else:
            out.append(db)
    return out

def _T_raw(flat, shape):
    if len(shape) != 2:
        raise ValueError('transpose 仅支持 2D 数组, 当前 ' + str(shape))
    n = shape[0]
    m = shape[1]
    of = []
    for i in range(m):
        for j in range(n):
            of.append(flat[j * m + i])
    return of, [m, n]

# ---------- ndarray ----------

class ndarray:
    def __init__(self, flat, shape):
        self.data = list(flat)
        self.shape = list(shape)
        self.ndim = len(shape)
        self.size = _prod(shape)
        self.dtype = 'float64'
    def _mk(self, flat, shape):
        return ndarray(flat, shape)
    def reshape(self, *shape):
        if len(shape) == 1 and isinstance(shape[0], list):
            shape = shape[0]
        if _prod(shape) != self.size:
            raise ValueError('reshape 元素数不匹配: ' + str(self.shape) + ' → ' + str(shape))
        return ndarray(list(self.data), list(shape))
    def T(self):
        of, osh = _T_raw(self.data, self.shape)
        return ndarray(of, osh)
    def item(self):
        if self.size != 1:
            raise ValueError('item(): 仅限单元素数组')
        return self.data[0]
    def tolist(self):
        return _unnest(self.data, self.shape)
    def copy(self):
        return ndarray(list(self.data), list(self.shape))
    def _scale(self, k):
        return ndarray([v * k for v in self.data], self.shape)
    def __len__(self):
        if len(self.shape) == 0:
            raise TypeError('len() of unsized object')
        return self.shape[0]
    def __add__(self, o):
        o = _coerce(o)
        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x + y)
        return ndarray(of, osh)
    def __radd__(self, o):
        return self.__add__(o)
    def __sub__(self, o):
        o = _coerce(o)
        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x - y)
        return ndarray(of, osh)
    def __rsub__(self, o):
        o = _coerce(o)
        return o.__sub__(self)
    def __mul__(self, o):
        o = _coerce(o)
        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x * y)
        return ndarray(of, osh)
    def __rmul__(self, o):
        return self.__mul__(o)
    def __truediv__(self, o):
        o = _coerce(o)
        of, osh = _map2(self.data, self.shape, o.data, o.shape, lambda x, y: x / y)
        return ndarray(of, osh)
    def __matmul__(self, o):
        o = _coerce(o)
        of, osh = _mm_raw(self.data, self.shape, o.data, o.shape)
        return ndarray(of, osh)
    def __repr__(self):
        return 'array(' + _fmt(self.data, self.shape) + ')'
    def __str__(self):
        return _fmt(self.data, self.shape)

def _coerce(x):
    if isinstance(x, ndarray):
        return x
    if isinstance(x, int) or isinstance(x, float):
        return ndarray([x * 1.0], [])
    if isinstance(x, list):
        f, s = _num(x)
        return ndarray(f, s)
    raise TypeError('不支持的操作数类型: ' + str(type(x)))

def _unnest(flat, shape):
    if len(shape) == 0:
        return flat[0]
    if len(shape) == 1:
        return [v for v in flat]
    st = _strides(shape)
    out = []
    for i in range(shape[0]):
        out.append(_unnest(flat[i * st[0]:i * st[0] + st[0]], shape[1:]))
    return out

def _f2s(v):
    if v == int(v) and abs(v) < 1e15:
        return str(int(v)) + '.'
    return str(v)

def _fmt(flat, shape):
    if len(shape) == 0:
        return _f2s(flat[0])
    if len(shape) == 1:
        parts = []
        for v in flat:
            parts.append(_f2s(v))
        return '[' + ', '.join(parts) + ']'
    st = _strides(shape)
    parts = []
    for i in range(shape[0]):
        parts.append(_fmt(flat[i * st[0]:i * st[0] + st[0]], shape[1:]))
    return '[' + ', '.join(parts) + ']'

def _mm_raw(af, ash, bf, bsh):
    if len(ash) == 1 and len(bsh) == 1:
        if len(af) != len(bf):
            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))
        s = 0.0
        for i in range(len(af)):
            s = s + af[i] * bf[i]
        return [s], []
    if len(ash) == 2 and len(bsh) == 1:
        n = ash[0]
        k = ash[1]
        if k != len(bf):
            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))
        out = []
        for i in range(n):
            s = 0.0
            for j in range(k):
                s = s + af[i * k + j] * bf[j]
            out.append(s)
        return out, [n]
    if len(ash) == 1 and len(bsh) == 2:
        k = bsh[0]
        m = bsh[1]
        if k != len(af):
            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))
        out = []
        for j in range(m):
            s = 0.0
            for i in range(k):
                s = s + af[i] * bf[i * m + j]
            out.append(s)
        return out, [m]
    if len(ash) == 2 and len(bsh) == 2:
        n = ash[0]
        k = ash[1]
        k2 = bsh[0]
        m = bsh[1]
        if k != k2:
            raise ValueError('shape mismatch: ' + str(ash) + ' @ ' + str(bsh))
        out = []
        for i in range(n):
            for j in range(m):
                s = 0.0
                for p in range(k):
                    s = s + af[i * k + p] * bf[p * m + j]
                out.append(s)
        return out, [n, m]
    raise ValueError('matmul 仅支持 1D/2D 数组')

# ---------- 构造函数 ----------

def array(x):
    f, s = _num(x)
    return ndarray(f, s)

def zeros(*shape):
    if len(shape) == 1 and isinstance(shape[0], list):
        shape = shape[0]
    n = _prod(shape)
    return ndarray([0.0 for _ in range(n)], list(shape))

def zeros_like(a):
    return zeros(a.shape)

def ones(*shape):
    if len(shape) == 1 and isinstance(shape[0], list):
        shape = shape[0]
    n = _prod(shape)
    return ndarray([1.0 for _ in range(n)], list(shape))

def ones_like(a):
    return ones(a.shape)

def full(shape, v):
    if isinstance(shape, int):
        shape = [shape]
    n = _prod(shape)
    return ndarray([v * 1.0 for _ in range(n)], list(shape))

def eye(n):
    data = [0.0 for _ in range(n * n)]
    for i in range(n):
        data[i * n + i] = 1.0
    return ndarray(data, [n, n])

def arange(a, b=None, step=1.0):
    if b is None:
        b = a * 1.0
        a = 0.0
    out = []
    v = a * 1.0
    while (step > 0 and v < b) or (step < 0 and v > b):
        out.append(v)
        v = v + step
    return ndarray(out, [len(out)])

def linspace(a, b, num=50):
    out = []
    if num == 1:
        return ndarray([a * 1.0], [1])
    step = (b - a) / (num - 1)
    for i in range(num):
        out.append(a + step * i)
    return ndarray(out, [num])

def _randn1():
    u1 = _random.random()
    u2 = _random.random()
    if u1 < 1e-12:
        u1 = 1e-12
    return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * 3.141592653589793 * u2)

def randn(*shape):
    if len(shape) == 1 and isinstance(shape[0], list):
        shape = shape[0]
    n = _prod(shape)
    return ndarray([_randn1() for _ in range(n)], list(shape))

def rand(*shape):
    if len(shape) == 1 and isinstance(shape[0], list):
        shape = shape[0]
    n = _prod(shape)
    return ndarray([_random.random() for _ in range(n)], list(shape))

# ---------- ufunc ----------

def exp(a):
    a = _coerce(a)
    return ndarray([math.exp(v) for v in a.data], a.shape)

def log(a):
    a = _coerce(a)
    return ndarray([math.log(v) for v in a.data], a.shape)

def sqrt(a):
    a = _coerce(a)
    return ndarray([math.sqrt(v) for v in a.data], a.shape)

def abs(a):
    a = _coerce(a)
    return ndarray([fabs1(v) for v in a.data], a.shape)

def fabs1(v):
    if v < 0:
        return -v
    return v

def sin(a):
    a = _coerce(a)
    return ndarray([math.sin(v) for v in a.data], a.shape)

def cos(a):
    a = _coerce(a)
    return ndarray([math.cos(v) for v in a.data], a.shape)

def dot(a, b):
    a = _coerce(a)
    b = _coerce(b)
    of, osh = _mm_raw(a.data, a.shape, b.data, b.shape)
    return ndarray(of, osh)

def matmul(a, b):
    return dot(a, b)

def transpose(a):
    a = _coerce(a)
    of, osh = _T_raw(a.data, a.shape)
    return ndarray(of, osh)

# ---------- 归约 (axis=None / 0 / 1, 限 1D/2D) ----------

def _reduce(a, fn, axis=None, keepdims=False):
    a = _coerce(a)
    if axis is None:
        s = 0.0
        for v in a.data:
            s = fn(s, v)
        if keepdims and len(a.shape) > 0:
            sh = [1 for _ in a.shape]
            return ndarray([s], sh)
        return ndarray([s], [])
    if len(a.shape) != 2:
        raise ValueError('axis 归约仅支持 2D 数组, 当前 ' + str(a.shape))
    n = a.shape[0]
    m = a.shape[1]
    if axis == 0:
        out = []
        for j in range(m):
            s = a.data[j]
            for i in range(1, n):
                s = fn(s, a.data[i * m + j])
            out.append(s)
        if keepdims:
            return ndarray(out, [1, m])
        return ndarray(out, [m])
    if axis == 1:
        out = []
        for i in range(n):
            s = a.data[i * m]
            for j in range(1, m):
                s = fn(s, a.data[i * m + j])
            out.append(s)
        if keepdims:
            return ndarray(out, [n, 1])
        return ndarray(out, [n])
    raise ValueError('axis 仅支持 None/0/1')

def sum(a, axis=None):
    return _reduce(a, lambda x, y: x + y, axis)

def mean(a, axis=None):
    a = _coerce(a)
    if axis is None:
        return _reduce(a, lambda x, y: x + y, None)._scale(1.0 / a.size)
    r = _reduce(a, lambda x, y: x + y, axis)
    if axis == 0:
        return r._scale(1.0 / a.shape[0])
    return r._scale(1.0 / a.shape[1])

def max(a, axis=None):
    def fmax(x, y):
        if y > x:
            return y
        return x
    return _reduce(a, fmax, axis)

def min(a, axis=None):
    def fmin(x, y):
        if y < x:
            return y
        return x
    return _reduce(a, fmin, axis)

def argmax(a, axis=None):
    a = _coerce(a)
    if axis is None:
        bi = 0
        bv = a.data[0]
        for i in range(1, len(a.data)):
            if a.data[i] > bv:
                bv = a.data[i]
                bi = i
        return ndarray([bi * 1.0], [])
    if len(a.shape) != 2:
        raise ValueError('axis 归约仅支持 2D 数组')
    n = a.shape[0]
    m = a.shape[1]
    if axis == 0:
        out = []
        for j in range(m):
            bi = 0
            bv = a.data[j]
            for i in range(1, n):
                if a.data[i * m + j] > bv:
                    bv = a.data[i * m + j]
                    bi = i
            out.append(bi * 1.0)
        return ndarray(out, [m])
    out = []
    for i in range(n):
        bi = 0
        bv = a.data[i * m]
        for j in range(1, m):
            if a.data[i * m + j] > bv:
                bv = a.data[i * m + j]
                bi = j
        out.append(bi * 1.0)
    return ndarray(out, [n])

def argmin(a, axis=None):
    a = _coerce(a)
    neg = ndarray([-v for v in a.data], a.shape)
    return argmax(neg, axis)

# ---------- random 子模块 ----------

def _rseed(n):
    _random.seed(n)
    return None

def _rrandom():
    return _random.random()

def _rrandn(*shape):
    return randn(*shape)

def _runiform(lo=0.0, hi=1.0):
    return _random.uniform(lo, hi)

def _rint(lo, hi=None):
    if hi is None:
        hi = lo
        lo = 0
    return int(_random.uniform(lo, hi))

# ---------- 其他 ----------

def where(cond, a, b):
    # cond/a/b 为 1D 等长序列或标量
    a = _coerce(a)
    b = _coerce(b)
    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x)
    condc = _coerce(cond)
    out = []
    for i in range(len(of)):
        cv = condc.data[i % len(condc.data)]
        if cv != 0.0:
            out.append(of[i])
        else:
            out.append(b.data[i % len(b.data)])
    return ndarray(out, osh)

def clip(a, lo, hi):
    a = _coerce(a)
    out = []
    for v in a.data:
        if v < lo:
            out.append(lo * 1.0)
        elif v > hi:
            out.append(hi * 1.0)
        else:
            out.append(v)
    return ndarray(out, a.shape)

__version__ = '1.26.0-mini'

# ---------- linalg 兼容层 ----------

def _lnorm(a):
    a = _coerce(a)
    if len(a.shape) > 2:
        raise ValueError('norm 仅支持 1D/2D 数组')
    s = 0.0
    for v in a.data:
        s = s + v * v
    return math.sqrt(s)

def _lmatpow(a, n):
    a = _coerce(a)
    if len(a.shape) != 2 or a.shape[0] != a.shape[1]:
        raise ValueError('matrix_power 仅支持方阵')
    n = int(n)
    r = eye(a.shape[0])
    b = a.copy()
    while n > 0:
        if n % 2 == 1:
            r = r @ b
        b = b @ b
        n = n // 2
    return r
