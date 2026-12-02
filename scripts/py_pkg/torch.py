# torch.py — mini-torch: 张量 + autograd + nn + optim (纯 Python 自研实现)
# API 对齐 PyTorch 核心: tensor/zeros/ones/randn/arange、广播、@、backward、nn.Module/Linear/
# ReLU/Tanh/Sigmoid/Sequential/MSELoss、optim.SGD/Adam、no_grad/detach
import math
import random as _random

# 梯度开关用 list 单元格: global 语句按引擎语义写入"当前执行模块"的 env,
# 而 torch 的运算函数定义在 torch 模块 env — 原地改写同一对象保证跨模块可见
_grad_enabled = [True]

# ---------- 形状工具 ----------

def _prod(shape):
    n = 1
    for s in shape:
        n *= s
    return n

def _num(x):
    # 嵌套列表 → (flat, shape)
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

def _map2(af, ashape, bf, bshape, fn):
    # 双操作数逐元素(广播), 返回 (flat, out_shape)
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

def _unb(gf, gshape, tshape):
    # 梯度按广播规则归约回目标形状 (sum over broadcast dims)
    r = len(gshape)
    if len(tshape) > r:
        r = len(tshape)
    G = _pad(gshape, r)
    T = _pad(tshape, r)
    gst = _strides(G)
    tst = _strides(tshape)
    n = _prod(tshape)
    out = [0.0 for _ in range(n)]
    total = _prod(gshape)
    for gi in range(total):
        ti = 0
        for d in range(r):
            k = (gi // gst[d]) % G[d]
            if T[d] == 1:
                k = 0
            if d >= r - len(tshape):
                ti = ti + k * tst[d - (r - len(tshape))]
        out[ti] = out[ti] + gf[gi]
    return out

def _acc(cur, gflat, shape):
    # 梯度累加 (不建图)
    if cur is None:
        return Tensor(gflat, shape)
    nf = []
    for i in range(len(gflat)):
        nf.append(cur.data[i] + gflat[i])
    return Tensor(nf, shape)

# ---------- 张量 ----------

class Tensor:
    def __init__(self, data, shape=None, requires_grad=False, children=(), bwd=None):
        if shape is None:
            f, s = _num(data)
            self.data = f
            self.shape = s
        else:
            self.data = list(data)
            self.shape = list(shape)
        self.requires_grad = requires_grad
        self.grad = None
        self.children = children
        self.bwd = bwd

    def _rg(self):
        return _grad_enabled[0] and self.requires_grad

    def item(self):
        if _prod(self.shape) != 1:
            raise ValueError('item(): 仅限单元素张量, 当前形状 ' + str(self.shape))
        return self.data[0]

    def detach(self):
        return Tensor(list(self.data), list(self.shape))

    def backward(self, grad=None):
        backward_impl(self, grad)

    def zero_grad(self):
        self.grad = None

    def numpy(self):
        return list(self.data)

    def tolist(self):
        return _unnest(self.data, self.shape)

    def T(self):
        return transpose(self)

    def __add__(self, o):
        return add(self, o)

    def __radd__(self, o):
        return add(o, self)

    def __sub__(self, o):
        return sub(self, o)

    def __rsub__(self, o):
        return sub(o, self)

    def __mul__(self, o):
        return mul(self, o)

    def __rmul__(self, o):
        return mul(o, self)

    def __truediv__(self, o):
        return div(self, o)

    def __rtruediv__(self, o):
        return div(o, self)

    def __pow__(self, o):
        return pow(self, o)

    def __neg__(self):
        return neg(self)

    def __matmul__(self, o):
        return matmul(self, o)

    def __repr__(self):
        s = 'tensor(' + _fmt(self.data, self.shape)
        if self.requires_grad:
            s = s + ', requires_grad=True'
        return s + ')'

    def __str__(self):
        return self.__repr__()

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
    return '%.4f' % v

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

def _tt(x):
    # 标量/列表 → Tensor
    if isinstance(x, Tensor):
        return x
    if isinstance(x, int) or isinstance(x, float):
        return Tensor([x * 1.0], [])
    if isinstance(x, list):
        f, s = _num(x)
        return Tensor(f, s)
    raise TypeError('不支持的操作数类型: ' + str(type(x)))

# ---------- 逐元素运算 ----------

def add(a, b):
    a = _tt(a)
    b = _tt(b)
    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x + y)
    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)
    T = Tensor(of, osh, rg, (a, b))
    def _bwd():
        g = T.grad
        if a.requires_grad:
            gf, gs = _map2(g.data, g.shape, [1.0 for _ in b.data], b.shape, lambda x, y: x * y)
            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)
        if b.requires_grad:
            gf2, gs2 = _map2(g.data, g.shape, [1.0 for _ in a.data], a.shape, lambda x, y: x * y)
            b.grad = _acc(b.grad, _unb(gf2, gs2, b.shape), b.shape)
    T.bwd = _bwd
    return T

def sub(a, b):
    a = _tt(a)
    b = _tt(b)
    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x - y)
    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)
    T = Tensor(of, osh, rg, (a, b))
    def _bwd():
        g = T.grad
        if a.requires_grad:
            gf, gs = _map2(g.data, g.shape, [1.0 for _ in b.data], b.shape, lambda x, y: x * y)
            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)
        if b.requires_grad:
            gf2, gs2 = _map2(g.data, g.shape, [1.0 for _ in a.data], a.shape, lambda x, y: x * y)
            ng = []
            for v in gf2:
                ng.append(-v)
            b.grad = _acc(b.grad, _unb(ng, gs2, b.shape), b.shape)
    T.bwd = _bwd
    return T

def mul(a, b):
    a = _tt(a)
    b = _tt(b)
    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x * y)
    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)
    T = Tensor(of, osh, rg, (a, b))
    def _bwd():
        g = T.grad
        if a.requires_grad:
            gf, gs = _map2(g.data, g.shape, b.data, b.shape, lambda x, y: x * y)
            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)
        if b.requires_grad:
            gf2, gs2 = _map2(g.data, g.shape, a.data, a.shape, lambda x, y: x * y)
            b.grad = _acc(b.grad, _unb(gf2, gs2, b.shape), b.shape)
    T.bwd = _bwd
    return T

def div(a, b):
    a = _tt(a)
    b = _tt(b)
    of, osh = _map2(a.data, a.shape, b.data, b.shape, lambda x, y: x / y)
    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)
    T = Tensor(of, osh, rg, (a, b))
    def _bwd():
        g = T.grad
        if a.requires_grad:
            gf, gs = _map2(g.data, g.shape, b.data, b.shape, lambda x, y: x / y)
            a.grad = _acc(a.grad, _unb(gf, gs, a.shape), a.shape)
        if b.requires_grad:
            num, ns = _map2(g.data, g.shape, a.data, a.shape, lambda x, y: x * y)
            b2, b2s = _map2(b.data, b.shape, b.data, b.shape, lambda x, y: x * y)
            gf2, gs2 = _map2(num, ns, b2, b2s, lambda x, y: -(x / y))
            b.grad = _acc(b.grad, _unb(gf2, gs2, b.shape), b.shape)
    T.bwd = _bwd
    return T

def pow(t, e):
    t = _tt(t)
    e = _tt(e)
    if _prod(e.shape) != 1:
        raise ValueError('pow 仅支持标量指数')
    ev = e.data[0]
    of, osh = _map2(t.data, t.shape, e.data, e.shape, lambda x, y: x ** y)
    rg = _grad_enabled[0] and t.requires_grad
    T = Tensor(of, osh, rg, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf, gs = _map2(g.data, g.shape, t.data, t.shape, lambda x, y: x * ev * (y ** (ev - 1.0)))
            t.grad = _acc(t.grad, _unb(gf, gs, t.shape), t.shape)
    T.bwd = _bwd
    return T

def neg(t):
    t = _tt(t)
    of = []
    for v in t.data:
        of.append(-v)
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            ng = []
            for v in g.data:
                ng.append(-v)
            t.grad = _acc(t.grad, ng, t.shape)
    T.bwd = _bwd
    return T

def _expx(x):
    # 数值安全 exp
    if x > 30.0:
        return math.exp(30.0)
    if x < -30.0:
        return math.exp(-30.0)
    return math.exp(x)

def exp(t):
    t = _tt(t)
    of = []
    for v in t.data:
        of.append(_expx(v))
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf = []
            for i in range(len(g.data)):
                gf.append(g.data[i] * T.data[i])
            t.grad = _acc(t.grad, gf, t.shape)
    T.bwd = _bwd
    return T

def log(t):
    t = _tt(t)
    of = []
    for v in t.data:
        of.append(math.log(v))
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf = []
            for i in range(len(g.data)):
                gf.append(g.data[i] / t.data[i])
            t.grad = _acc(t.grad, gf, t.shape)
    T.bwd = _bwd
    return T

def sqrt(t):
    t = _tt(t)
    of = []
    for v in t.data:
        of.append(math.sqrt(v))
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf = []
            for i in range(len(g.data)):
                gf.append(g.data[i] / (2.0 * T.data[i]))
            t.grad = _acc(t.grad, gf, t.shape)
    T.bwd = _bwd
    return T

def _tanh1(x):
    if x > 20.0:
        return 1.0
    if x < -20.0:
        return -1.0
    e2 = _expx(2.0 * x)
    return (e2 - 1.0) / (e2 + 1.0)

def tanh(t):
    t = _tt(t)
    of = []
    for v in t.data:
        of.append(_tanh1(v))
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf = []
            for i in range(len(g.data)):
                y = T.data[i]
                gf.append(g.data[i] * (1.0 - y * y))
            t.grad = _acc(t.grad, gf, t.shape)
    T.bwd = _bwd
    return T

def sigmoid(t):
    t = _tt(t)
    of = []
    for v in t.data:
        if v >= 0:
            of.append(1.0 / (1.0 + _expx(-v)))
        else:
            z = _expx(v)
            of.append(z / (1.0 + z))
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf = []
            for i in range(len(g.data)):
                y = T.data[i]
                gf.append(g.data[i] * y * (1.0 - y))
            t.grad = _acc(t.grad, gf, t.shape)
    T.bwd = _bwd
    return T

def relu(t):
    t = _tt(t)
    of = []
    for v in t.data:
        if v > 0:
            of.append(v)
        else:
            of.append(0.0)
    T = Tensor(of, t.shape, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            gf = []
            for i in range(len(g.data)):
                if t.data[i] > 0:
                    gf.append(g.data[i])
                else:
                    gf.append(0.0)
            t.grad = _acc(t.grad, gf, t.shape)
    T.bwd = _bwd
    return T

# ---------- 归约 ----------

def sum(t):
    t = _tt(t)
    s = 0.0
    for v in t.data:
        s = s + v
    T = Tensor([s], [], _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad.data[0]
            t.grad = _acc(t.grad, [g for _ in t.data], t.shape)
    T.bwd = _bwd
    return T

def mean(t):
    t = _tt(t)
    n = _prod(t.shape)
    s = 0.0
    for v in t.data:
        s = s + v
    T = Tensor([s / n], [], _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad.data[0] / n
            t.grad = _acc(t.grad, [g for _ in t.data], t.shape)
    T.bwd = _bwd
    return T

# ---------- 形状操作 ----------

def _T_raw(flat, shape):
    if len(shape) != 2:
        raise ValueError('transpose 仅支持 2D 张量, 当前 ' + str(shape))
    n = shape[0]
    m = shape[1]
    of = []
    for i in range(m):
        for j in range(n):
            of.append(flat[j * m + i])
    return of, [m, n]

def transpose(t):
    t = _tt(t)
    of, osh = _T_raw(t.data, t.shape)
    T = Tensor(of, osh, _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            gf, gs = _T_raw(T.grad.data, T.grad.shape)
            t.grad = _acc(t.grad, gf, gs)
    T.bwd = _bwd
    return T

def reshape(t, *shape):
    t = _tt(t)
    if len(shape) == 1 and isinstance(shape[0], list):
        shape = shape[0]
    n = _prod(t.shape)
    if _prod(shape) != n:
        raise ValueError('reshape 元素数不匹配: ' + str(t.shape) + ' → ' + str(shape))
    T = Tensor(list(t.data), list(shape), _grad_enabled[0] and t.requires_grad, (t,))
    def _bwd():
        if t.requires_grad:
            g = T.grad
            t.grad = _acc(t.grad, list(g.data), t.shape)
    T.bwd = _bwd
    return T

# ---------- matmul ----------

def _mm_raw(af, ash, bf, bsh):
    if len(ash) == 1 and len(bsh) == 1:
        if len(af) != len(bf):
            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))
        s = 0.0
        for i in range(len(af)):
            s = s + af[i] * bf[i]
        return [s], []
    if len(ash) == 2 and len(bsh) == 1:
        n = ash[0]
        k = ash[1]
        if k != len(bf):
            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))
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
            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))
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
            raise ValueError('matmul 维度不匹配: ' + str(ash) + ' @ ' + str(bsh))
        out = []
        for i in range(n):
            for j in range(m):
                s = 0.0
                for p in range(k):
                    s = s + af[i * k + p] * bf[p * m + j]
                out.append(s)
        return out, [n, m]
    raise ValueError('matmul 仅支持 1D/2D 张量: ' + str(ash) + ' @ ' + str(bsh))

def matmul(a, b):
    a = _tt(a)
    b = _tt(b)
    of, osh = _mm_raw(a.data, a.shape, b.data, b.shape)
    rg = _grad_enabled[0] and (a.requires_grad or b.requires_grad)
    T = Tensor(of, osh, rg, (a, b))
    def _bwd():
        g = T.grad
        if a.requires_grad:
            if len(a.shape) == 1 and len(b.shape) == 1:
                a.grad = _acc(a.grad, _unb(g.data, g.shape, a.shape), a.shape)
            elif len(a.shape) == 1:
                ga, gas = _mm_raw(b.data, b.shape, g.data, g.shape)
                a.grad = _acc(a.grad, _unb(ga, gas, a.shape), a.shape)
            elif len(b.shape) == 1:
                # out(n,) = A(n,k)@b(k,) → dA = outer(g, b)
                gf = []
                for i in range(a.shape[0]):
                    for j in range(a.shape[1]):
                        gf.append(g.data[i] * b.data[j])
                a.grad = _acc(a.grad, gf, a.shape)
            else:
                bt, bts = _T_raw(b.data, b.shape)
                ga, gas = _mm_raw(g.data, g.shape, bt, bts)
                a.grad = _acc(a.grad, _unb(ga, gas, a.shape), a.shape)
        if b.requires_grad:
            if len(a.shape) == 1 and len(b.shape) == 1:
                b.grad = _acc(b.grad, _unb(g.data, g.shape, b.shape), b.shape)
            elif len(a.shape) == 1:
                # out(m,) = a(k)@B(k,m) → dB[i,j] = a[i]*g[j]
                gf = []
                for i in range(b.shape[0]):
                    for j in range(b.shape[1]):
                        gf.append(a.data[i] * g.data[j])
                b.grad = _acc(b.grad, gf, b.shape)
            elif len(b.shape) == 1:
                at, ats = _T_raw(a.data, a.shape)
                gb, gbs = _mm_raw(at, ats, g.data, g.shape)
                b.grad = _acc(b.grad, _unb(gb, gbs, b.shape), b.shape)
            else:
                at, ats = _T_raw(a.data, a.shape)
                gb, gbs = _mm_raw(at, ats, g.data, g.shape)
                b.grad = _acc(b.grad, _unb(gb, gbs, b.shape), b.shape)
    T.bwd = _bwd
    return T

# ---------- backward ----------

def backward_impl(t, grad=None):
    if grad is None:
        n = _prod(t.shape)
        grad = Tensor([1.0 for _ in range(n)], list(t.shape))
    else:
        grad = _tt(grad)
    if t.grad is None:
        t.grad = Tensor([0.0 for _ in t.data], list(t.shape))
    topo = []
    visited = {}
    def build(x):
        if visited.get(x):
            return
        visited[x] = True
        for c in x.children:
            build(c)
        topo.append(x)
    build(t)
    t.grad = _acc(t.grad, grad.data, grad.shape)
    i = len(topo) - 1
    while i >= 0:
        node = topo[i]
        if node.bwd is not None and node.requires_grad:
            node.bwd()
        i -= 1

def backward(t, grad=None):
    backward_impl(t, grad)

# ---------- 构造函数 ----------

def tensor(data, requires_grad=False):
    f, s = _num(data)
    return Tensor(f, s, requires_grad)

def zeros(*shape):
    n = 1
    for s in shape:
        n *= s
    return Tensor([0.0 for _ in range(n)], list(shape))

def ones(*shape):
    n = 1
    for s in shape:
        n *= s
    return Tensor([1.0 for _ in range(n)], list(shape))

def _randn1():
    # Box-Muller 标准正态
    u1 = _random.random()
    u2 = _random.random()
    if u1 < 1e-12:
        u1 = 1e-12
    return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * 3.141592653589793 * u2)

def randn(*shape):
    n = 1
    for s in shape:
        n *= s
    return Tensor([_randn1() for _ in range(n)], list(shape))

def arange(a, b=None, step=1.0):
    if b is None:
        b = a * 1.0
        a = 0.0
    out = []
    v = a * 1.0
    while (step > 0 and v < b) or (step < 0 and v > b):
        out.append(v)
        v = v + step
    return Tensor(out, [len(out)])

def manual_seed(seed):
    _random.seed(seed)
    return None

# ---------- no_grad / enable_grad ----------

class _NoGrad:
    def __enter__(self):
        _grad_enabled[0] = False
        return None
    def __exit__(self, a, b, c):
        _grad_enabled[0] = True
        return False

def no_grad():
    return _NoGrad()

def enable_grad():
    _grad_enabled[0] = True
    return None

def is_grad_enabled():
    return _grad_enabled[0]

# ---------- nn ----------

class Module:
    def __init__(self):
        self._ps = []
        self._ms = []
    def parameters(self):
        ps = []
        for p in self._ps:
            ps.append(p)
        for m in self._ms:
            ps = ps + m.parameters()
        return ps
    def zero_grad(self):
        for p in self.parameters():
            p.grad = None
    def __call__(self, *args):
        return self.forward(*args)

class Linear(Module):
    def __init__(self, ni, no):
        Module.__init__(self)
        lim = 1.0
        if ni > 0:
            lim = 1.0 / math.sqrt(ni)
        w = []
        for _ in range(no * ni):
            w.append(_random.uniform(-lim, lim))
        self.weight = Tensor(w, [no, ni], True)
        self.bias = Tensor([0.0 for _ in range(no)], [no], True)
        self._ps = [self.weight, self.bias]
        self.ni = ni
        self.no = no
    def forward(self, x):
        return matmul(x, transpose(self.weight)) + self.bias

class ReLU(Module):
    def __init__(self):
        Module.__init__(self)
    def forward(self, x):
        return relu(x)

class Tanh(Module):
    def __init__(self):
        Module.__init__(self)
    def forward(self, x):
        return tanh(x)

class Sigmoid(Module):
    def __init__(self):
        Module.__init__(self)
    def forward(self, x):
        return sigmoid(x)

class Sequential(Module):
    def __init__(self, *mods):
        Module.__init__(self)
        self.mods = []
        for m in mods:
            self.mods.append(m)
            self._ms.append(m)
    def forward(self, x):
        for m in self.mods:
            x = m(x)
        return x

class MSELoss(Module):
    def __init__(self):
        Module.__init__(self)
    def forward(self, pred, target):
        d = pred - target
        d2 = d * d
        return mean(d2)

# ---------- optim ----------

class SGD:
    def __init__(self, params, lr=0.01):
        self.params = params
        self.lr = lr
    def step(self):
        for p in self.params:
            if p.grad is not None:
                lr = self.lr
                g = p.grad.data
                p.data = [p.data[i] - lr * g[i] for i in range(len(p.data))]
    def zero_grad(self):
        for p in self.params:
            p.grad = None

class Adam:
    def __init__(self, params, lr=0.001, b1=0.9, b2=0.999, eps=1e-8):
        self.params = params
        self.lr = lr
        self.b1 = b1
        self.b2 = b2
        self.eps = eps
        self.t = 0
        self.m = [[0.0] for _ in params]
        self.v = [[0.0] for _ in params]
    def step(self):
        self.t = self.t + 1
        for i in range(len(self.params)):
            p = self.params[i]
            if p.grad is None:
                continue
            g = p.grad.data
            if len(self.m[i]) != len(g):
                self.m[i] = [0.0 for _ in g]
                self.v[i] = [0.0 for _ in g]
            nd = []
            for j in range(len(g)):
                self.m[i][j] = self.b1 * self.m[i][j] + (1.0 - self.b1) * g[j]
                self.v[i][j] = self.b2 * self.v[i][j] + (1.0 - self.b2) * g[j] * g[j]
                mh = self.m[i][j] / (1.0 - self.b1 ** self.t)
                vh = self.v[i][j] / (1.0 - self.b2 ** self.t)
                nd.append(p.data[j] - self.lr * mh / (math.sqrt(vh) + self.eps))
            p.data = nd
    def zero_grad(self):
        for p in self.params:
            p.grad = None

__version__ = '2.5.0-mini'
