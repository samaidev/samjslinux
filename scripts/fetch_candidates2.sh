#!/bin/bash
# 补拉: 修正路径 + gobyexample 并发语料
set -u
mkdir -p /tmp/cand/py /tmp/cand/cpp /tmp/cand/go
RAW=https://raw.githubusercontent.com/TheAlgorithms
GBE=https://raw.githubusercontent.com/mmcgrana/gobyexample/master/examples
fetch() {
  local dest="$1" url="$2"
  if curl -sfL --max-time 30 "$url" -o "$dest" 2>/dev/null && [ -s "$dest" ]; then
    echo "OK   $dest"
  else
    echo "FAIL $url"
    rm -f "$dest"
  fi
}

fetch /tmp/cand/py/catalan_number.py   $RAW/Python/master/maths/special_numbers/catalan_number.py
fetch /tmp/cand/cpp/kruskal.cpp        $RAW/C-Plus-Plus/master/greedy_algorithms/kruskals_minimum_spanning_tree.cpp
fetch /tmp/cand/cpp/gcd.cpp            $RAW/C-Plus-Plus/master/math/gcd_recursive_euclidean.cpp
fetch /tmp/cand/go/gcd.go              $RAW/Go/master/math/gcd/gcd.go
fetch /tmp/cand/go/catalannumber.go    $RAW/Go/master/math/catalan/catalannumber.go
fetch /tmp/cand/go/heapsort.go         $RAW/Go/master/sort/heapsort.go
fetch /tmp/cand/go/binaryinsertionsort.go $RAW/Go/master/sort/binaryinsertionsort.go

# gobyexample 并发系列 — 真实 goroutine 调度压测
for ex in goroutines channel-synchronization channel-directions range-over-channels closing-channels non-blocking-channel-operations select timeouts timers waitgroups mutexes worker-pools rate-limiting stateful-goroutines tickers generators; do
  fetch /tmp/cand/go/gbe_$ex.go $GBE/$ex/$ex.go
done
