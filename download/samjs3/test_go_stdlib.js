/* SamJS Go 标准库专项测试 — node test_go_stdlib.js */
'use strict';
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/go.js', 'utf8'));
let pass = 0, fail = 0;
const fails = [];
async function T(name, code, expect, opts){
  const cap = [];
  let r;
  try {
    r = await Go3.run(Object.assign({code, out: (s) => cap.push(s), err: (s) => cap.push(s)}, opts || {}));
  } catch(e){
    fail++; fails.push(name + '(THROW:' + String(e.message).slice(0, 60) + ')');
    console.log('FAIL', name, ':: THROW', String(e.message).slice(0, 110));
    return;
  }
  const out = cap.join('');
  const okOut = Array.isArray(expect) ? expect.every((x) => out.includes(x)) : out.includes(expect);
  const ok = typeof expect === 'string' && expect.startsWith('~') ? out.includes(expect.slice(1)) : (r.ok && (!expect || okOut));
  if(ok) pass++;
  else {
    fail++; fails.push(name);
    console.log('FAIL', name, '::ok=' + r.ok, JSON.stringify((r.error || '').slice(-200)), 'OUT:' + JSON.stringify(out.slice(0, 100)));
  }
}
(async () => {
  /* ---------- strings ---------- */
  await T('strings Trim族', `
package main
import ( "fmt"; "strings" )
func main() {
  fmt.Println(strings.TrimPrefix("/api/v1/x", "/api"), strings.TrimSuffix("a.txt", ".txt"), strings.TrimLeft("00123", "0"), strings.TrimRight("12.500", "0"))
}`, '/v1/x a 123 12.5');
  await T('strings Cut', `
package main
import ( "fmt"; "strings" )
func main() {
  b, a, found := strings.Cut("k=v=tail", "=")
  x, y, f2 := strings.Cut("nosep", "=")
  fmt.Println(b, a, found, x, y, f2)
}`, 'k v=tail true  nosep false');
  await T('strings LastIndex/ContainsAny', `
package main
import ( "fmt"; "strings" )
func main() {
  fmt.Println(strings.LastIndex("a/b/c", "/"), strings.ContainsAny("hello", "xyz"), strings.ContainsAny("hello", "ol"))
}`, '3 false true');
  await T('strings.Builder', `
package main
import ( "fmt"; "strings" )
func main() {
  var b strings.Builder
  b.WriteString("go")
  b.WriteString("-std")
  b.WriteByte('!')
  fmt.Println(b.String(), b.Len())
}`, 'go-std! 7');
  await T('strings.NewReplacer', `
package main
import ( "fmt"; "strings" )
func main() {
  r := strings.NewReplacer("a", "1", "b", "2")
  fmt.Println(r.Replace("abcba"))
}`, '12c21');
  await T('strings.Map', `
package main
import ( "fmt"; "strings" )
func main() {
  up := func(r int) int { return r - 32 }
  fmt.Println(strings.Map(up, "abc"))
}`, 'ABC');

  /* ---------- strconv ---------- */
  await T('strconv FormatBool/ParseUint', `
package main
import ( "fmt"; "strconv" )
func main() {
  n, e := strconv.ParseUint("ff", 16, 64)
  fmt.Println(strconv.FormatBool(2 > 1), n, e == nil)
}`, 'true 255 true');
  await T('strconv Unquote', `
package main
import ( "fmt"; "strconv" )
func main() {
  s, e := strconv.Unquote("\\"hi\\\\nthere\\"")
  fmt.Println(s, e == nil)
}`, 'hi\nthere true');

  /* ---------- math ---------- */
  await T('math 反三角/双曲/符号', `
package main
import ( "fmt"; "math" )
func main() {
  fmt.Println(math.Atan2(1, 1) > 0.78, math.Atan2(1, 1) < 0.79, math.Sinh(0) == 0, math.Signbit(-3.0), math.Signbit(3.0), math.Copysign(2, -1) == -2, math.Dim(3, 5) == 0, math.Dim(7, 2) == 5)
}`, 'true true true true false true true true');

  /* ---------- sort ---------- */
  await T('sort.SliceStable 稳定性', `
package main
import ( "fmt"; "sort" )
type P struct { K int; Id int }
func main() {
  xs := []P{ P{1, 1}, P{0, 2}, P{1, 3}, P{0, 4} }
  sort.SliceStable(xs, func(i, j int) bool { return xs[i].K < xs[j].K })
  fmt.Println(xs[0].Id, xs[1].Id, xs[2].Id, xs[3].Id)
}`, '2 4 1 3');
  await T('sort.SearchStrings/AreSorted', `
package main
import ( "fmt"; "sort" )
func main() {
  ss := []string{"a", "c", "x"}
  fmt.Println(sort.SearchStrings(ss, "b"), sort.IntsAreSorted([]int{1, 2, 2}), sort.StringsAreSorted(ss))
}`, '1 true true');
  await T('sort.Sort + Reverse', `
package main
import ( "fmt"; "sort" )
func main() {
  xs := []int{3, 1, 2}
  sort.Sort(xs)
  fmt.Println(xs[0], xs[1], xs[2])
  ys := []int{3, 1, 2}
  sort.Sort(sort.Reverse(ys))
  fmt.Println(ys[0], ys[1], ys[2])
}`, ['1 2 3', '3 2 1']);

  /* ---------- fmt ---------- */
  await T('fmt Fprintln/Fprint', `
package main
import ( "fmt"; "os" )
func main() {
  fmt.Fprintln(os.Stdout, "via-fprintln", 7)
  fmt.Fprint(os.Stdout, "a", "b")
  fmt.Println()
}`, 'via-fprintln 7\nab\n');
  await T('fmt.Errorf %w + errors.Is/Unwrap', `
package main
import ( "errors"; "fmt" )
func main() {
  base := errors.New("disk full")
  wrapped := fmt.Errorf("write failed: %w", base)
  fmt.Println(errors.Is(wrapped, base), errors.Unwrap(wrapped) == base, wrapped.Error())
}`, 'true true write failed: disk full');

  /* ---------- time ---------- */
  await T('time.ParseDuration', `
package main
import ( "fmt"; "time" )
func main() {
  d, e := time.ParseDuration("2h45m")
  d2, e2 := time.ParseDuration("300ms")
  _, e3 := time.ParseDuration("bogus")
  fmt.Println(d == 9900000000000, e == nil, d2 == 300000000, e2 == nil, e3 != nil)
}`, 'true true true true true');
  await T('time.Unix + UnixNano', `
package main
import ( "fmt"; "time" )
func main() {
  t := time.Unix(1700000000, 500)
  fmt.Println(t.Unix(), t.UnixMilli() == 1700000000000, t.UnixNano() == 1700000000000000500)
}`, '1700000000 true true');

  /* ---------- bytes ---------- */
  await T('bytes Equal/Index/Join/Repeat', `
package main
import ( "bytes"; "fmt" )
func main() {
  a := []byte("go")
  b := []byte("go")
  c := []byte("px")
  fmt.Println(bytes.Equal(a, b), bytes.Equal(a, c), bytes.Index([]byte("hello"), []byte("ll")), string(bytes.Join([][]byte{a, c}, []byte("-"))), string(bytes.Repeat(a, 3)))
}`, 'true false 2 go-px gogogo');
  await T('bytes.NewReader', `
package main
import ( "bytes"; "fmt" )
func main() {
  r := bytes.NewReader([]byte("xyz"))
  fmt.Println(r.Len(), r.Read(), r.Read())
}`, '3 120 121');

  /* ---------- os ---------- */
  await T('os Setenv/Hostname', `
package main
import ( "fmt"; "os" )
func main() {
  os.Setenv("K", "V")
  fmt.Println(os.Getenv("K"), os.Hostname() != "")
}`, ' true');

  /* ---------- unicode ---------- */
  await T('unicode IsSpace/IsPunct', `
package main
import ( "fmt"; "unicode" )
func main() {
  fmt.Println(unicode.IsSpace(' '), unicode.IsSpace('a'), unicode.IsPunct('!'), unicode.IsPunct('x'), unicode.IsASCII('z'))
}`, 'true false true false true');

  /* ---------- regexp ---------- */
  await T('regexp Match/Find/FindAll', `
package main
import ( "fmt"; "regexp" )
func main() {
  re := regexp.MustCompile("\\\\d+")
  fmt.Println(re.MatchString("a12b"), re.FindString("a12b34"), len(re.FindAllString("a1b22c", -1)), re.FindAllString("a1b22c", 1)[0])
}`, 'true 12 2 1');
  await T('regexp 子匹配与替换', `
package main
import ( "fmt"; "regexp" )
func main() {
  re := regexp.MustCompile("(\\\\w+)@(\\\\w+)\\\\.com")
  m := re.FindStringSubmatch("mail bob@ex.com now")
  fmt.Println(m[0], m[1], m[2], re.ReplaceAllString("a@b.com c@d.com", "$1 AT $2"))
}`, 'bob@ex.com bob ex a AT b c AT d');
  await T('regexp Split', `
package main
import ( "fmt"; "regexp" )
func main() {
  re := regexp.MustCompile("[,;]")
  parts := re.Split("a,b;c", -1)
  fmt.Println(len(parts), parts[0], parts[1], parts[2])
}`, '3 a b c');
  await T('regexp MustCompile panic 恢复', `
package main
import ( "fmt"; "regexp" )
func main() {
  defer func() { fmt.Println("recovered:", recover() != nil) }()
  _ = regexp.MustCompile("[unclosed")
  fmt.Println("no-panic")
}`, 'recovered: true');

  /* ---------- bufio ---------- */
  await T('bufio.Scanner 逐行', `
package main
import ( "bufio"; "fmt"; "strings" )
func main() {
  sc := bufio.NewScanner(strings.NewReader("line1\\nline2\\nline3"))
  n := 0
  for sc.Scan() { n++ }
  fmt.Println(n)
}`, '3');
  await T('bufio.Scanner Text 求和', `
package main
import ( "bufio"; "fmt"; "strconv"; "strings" )
func main() {
  sc := bufio.NewScanner(strings.NewReader("10\\n20\\n30"))
  sum := 0
  for sc.Scan() {
    v, _ := strconv.Atoi(sc.Text())
    sum += v
  }
  fmt.Println(sum)
}`, '60');
  await T('bufio.Scanner ScanWords', `
package main
import ( "bufio"; "fmt"; "strings" )
func main() {
  sc := bufio.NewScanner(strings.NewReader("one two  three"))
  sc.Split(bufio.ScanWords)
  w := []string{}
  for sc.Scan() { w = append(w, sc.Text()) }
  fmt.Println(len(w), w[2])
}`, '3 three');
  await T('bufio.NewReader ReadString', `
package main
import ( "bufio"; "fmt"; "strings" )
func main() {
  r := bufio.NewReader(strings.NewReader("aa:bb:cc"))
  p1, e1 := r.ReadString(':')
  p2, e2 := r.ReadString(':')
  fmt.Println(p1, e1 == nil, p2, e2 == nil)
}`, 'aa: true bb: true');

  /* ---------- io/ioutil ---------- */
  await T('ioutil WriteFile/ReadFile 往返', `
package main
import ( "fmt"; "io/ioutil" )
func main() {
  werr := ioutil.WriteFile("demo.txt", []byte("hello io"), 0644)
  data, rerr := ioutil.ReadFile("demo.txt")
  fmt.Println(werr == nil, string(data), rerr == nil)
}`, 'true hello io true');
  await T('ioutil ReadFile 缺失', `
package main
import ( "fmt"; "io/ioutil" )
func main() {
  _, err := ioutil.ReadFile("nope.txt")
  fmt.Println(err != nil)
}`, 'true');

  /* ---------- unicode/utf8 ---------- */
  await T('utf8 RuneCount/RuneLen', `
package main
import ( "fmt"; "unicode/utf8" )
func main() {
  fmt.Println(utf8.RuneCountInString("héllo"), utf8.RuneCountInString("你好"), utf8.RuneLen('A'), utf8.RuneLen('中'))
}`, '5 2 1 3');

  /* ---------- math/bits ---------- */
  await T('math/bits OnesCount/TrailingZeros/Len', `
package main
import ( "fmt"; "math/bits" )
func main() {
  fmt.Println(bits.OnesCount(255), bits.OnesCount32(0), bits.TrailingZeros32(8), bits.TrailingZeros32(0), bits.Len32(255), bits.Len32(1))
}`, '8 0 3 32 8 1');

  /* ---------- encoding/json ---------- */
  await T('json Marshal struct', `
package main
import ( "encoding/json"; "fmt" )
type P struct { Name string; Age int }
func main() {
  b, e := json.Marshal(P{Name: "sam", Age: 7})
  fmt.Println(e == nil, string(b))
}`, 'true {"Name":"sam","Age":7}');
  await T('json Marshal map + Indent', `
package main
import ( "encoding/json"; "fmt" )
func main() {
  m := map[string]int{"b": 2, "a": 1}
  b, e := json.MarshalIndent(m, "", " ")
  s := string(b)
  fmt.Println(e == nil, len(s) > 10, s[1] == '{' || s[0] == '{')
}`, 'true true true');
  await T('json Unmarshal 到 map', `
package main
import ( "encoding/json"; "fmt" )
func main() {
  var m map[string]int
  err := json.Unmarshal([]byte("{\\"x\\": 4, \\"y\\": 9}"), &m)
  fmt.Println(err == nil, m["x"], m["y"])
}`, 'true 4 9');
  await T('json Unmarshal 填充 struct', `
package main
import ( "encoding/json"; "fmt" )
type User struct { Id int; Name string }
func main() {
  var u User
  err := json.Unmarshal([]byte("{\\"Id\\": 3, \\"Name\\": \\"go\\"}"), &u)
  fmt.Println(err == nil, u.Id, u.Name)
}`, 'true 3 go');
  await T('json Unmarshal 错误输入', `
package main
import ( "encoding/json"; "fmt" )
func main() {
  var m map[string]int
  err := json.Unmarshal([]byte("{bad"), &m)
  fmt.Println(err != nil, json.Valid([]byte("[1,2]")))
}`, 'true true');

  await T('slices.Sort', `package main
import ("fmt"; "slices")
func main(){ s := []int{3,1,2}; slices.Sort(s); fmt.Println(s) }`, '[1 2 3]');
  await T('slices.SortFunc+Contains/Index', `package main
import ("fmt"; "slices")
func main(){ s := []string{"pear","apple","fig"}
  slices.SortFunc(s, func(a, b string) int { return len(a) - len(b) })
  fmt.Println(s, slices.Contains(s, "fig"), slices.Index(s, "apple")) }`, '[fig pear apple] true 2');
  await T('slices.BinarySearch+Compact', `package main
import ("fmt"; "slices")
func main(){ s := []int{1,2,2,3,5}
  i, found := slices.BinarySearch(s, 3)
  fmt.Println(i, found, slices.Compact(s))
  c := slices.Clone(s); fmt.Println(len(c))
  fmt.Println(slices.Insert([]int{1,5}, 1, 2, 3, 4))
  fmt.Println(slices.Delete([]int{1,2,3,4}, 1, 3)) }`, '3 true [1 2 3 5]');
  await T('slices.Equal/Min/Max/Concat', `package main
import ("fmt"; "slices")
func main(){ a := []int{1,2}; b := []int{1,2}
  fmt.Println(slices.Equal(a,b), slices.Min(3,1,2), slices.Max(3,1,2), slices.Concat(a, []int{9})) }`, 'true 1 3 [1 2 9]');
  await T('maps.Keys/Values/Clone', `package main
import ("fmt"; "maps")
func main(){ m := map[string]int{"a":1,"b":2}
  ks := maps.Keys(m); vs := maps.Values(m)
  fmt.Println(len(ks), len(vs), maps.Clone(m)["a"]) }`, '2 2 1');
  await T('cmp.Compare/Less', `package main
import ("fmt"; "cmp")
func main(){ fmt.Println(cmp.Compare(2, 1), cmp.Compare(1, 1), cmp.Compare(1, 2), cmp.Less(1, 2)) }`, '1 0 -1 true');
  await T('context.WithCancel', `package main
import ("fmt"; "context")
func main(){ ctx, cancel := context.WithCancel(context.Background())
  fmt.Println(ctx.Err())
  cancel()
  _, ok := <-ctx.Done()
  fmt.Println(ctx.Err() != nil, !ok) }`, '<nil>');
  await T('context.WithValue', `package main
import ("fmt"; "context")
func main(){ ctx := context.WithValue(context.Background(), "k", 42)
  fmt.Println(ctx.Value("k"), ctx.Value("nope")) }`, '42');
  await T('log.Print* 时间戳前缀', `package main
import "log"
func main(){ log.SetPrefix("[app] "); log.Printf("x=%d y=%s", 3, "hi") }`, '[app]');
  await T('log.Fatal 退出码', `package main
import "log"
func main(){ log.Fatal("bye") }`, '~bye');
  await T('csv.Reader ReadAll', `package main
import ("encoding/csv"; "fmt"; "strings")
func main(){ r := csv.NewReader(strings.NewReader("a,b\\n1,\\"2,\\"2\\"\\n"))
  rows := r.ReadAll()
  fmt.Println(len(rows), rows[0], rows[1]) }`, '2');
  await T('csv.Reader 自定义分隔符', `package main
import ("encoding/csv"; "fmt"; "strings")
func main(){ r := csv.NewReader(strings.NewReader("1;2\\n3;4\\n"))
  r.Comma = ';'
  for { row, ok := r.Read(); if !ok { break }; fmt.Println(row) } }`, '[1 2]');
  await T('csv.Writer + bytes.Buffer', `package main
import ("bytes"; "encoding/csv"; "fmt"; "os")
func main(){ var buf bytes.Buffer
  w := csv.NewWriter(&buf)
  w.Write([]string{"name", "age"})
  w.Write([]string{"li,ming", "18"})
  w.Flush()
  fmt.Print(buf.String()) }`, 'name,age');
  await T('filepath.Join/Base/Ext/Dir', `package main
import ("fmt"; "path/filepath")
func main(){ p := filepath.Join("a", "b", "..", "c.txt")
  fmt.Println(p, filepath.Base(p), filepath.Ext(p), filepath.Dir(p), filepath.IsAbs(p)) }`, 'a/c.txt c.txt .txt');
  await T('filepath.Clean/Rel/Match', `package main
import ("fmt"; "path/filepath")
func main(){ fmt.Println(filepath.Clean("/a/b/../c//./"), filepath.Rel("/a/b", "/a/c/d"))
  m, _ := filepath.Match("*.go", "main.go")
  fmt.Println(m) }`, '/a/c ../c/d');
  await T('path.Join', `package main
import ("fmt"; "path")
func main(){ fmt.Println(path.Join("a//b", "../c")) }`, 'a/c');
  console.log('==== GO 标准库测试汇总:', pass, '通过,', fail, '失败 ====');
  if(fails.length) console.log('失败项:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})();
