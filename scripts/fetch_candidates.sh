#!/bin/bash
# 候选新语料批拉 — 先进 /tmp/cand, 采纳后再并入 /tmp/realcode
set -u
mkdir -p /tmp/cand/py /tmp/cand/cpp /tmp/cand/go
RAW=https://raw.githubusercontent.com/TheAlgorithms
fetch() { # fetch <dest> <url>
  local dest="$1" url="$2"
  if curl -sfL --max-time 30 "$url" -o "$dest" 2>/dev/null && [ -s "$dest" ]; then
    echo "OK   $dest"
  else
    echo "FAIL $url"
    rm -f "$dest"
  fi
}

PY=$RAW/Python/master
fetch /tmp/cand/py/tim_sort.py                $PY/sorts/tim_sort.py
fetch /tmp/cand/py/breadth_first_search.py    $PY/graphs/breadth_first_search.py
fetch /tmp/cand/py/catalan_number.py          $PY/maths/catalan_number.py
fetch /tmp/cand/py/levenshtein_distance.py    $PY/strings/levenshtein_distance.py
fetch /tmp/cand/py/counting_sort.py           $PY/sorts/counting_sort.py
fetch /tmp/cand/py/floyd_warshall.py          $PY/dynamic_programming/floyd_warshall.py
fetch /tmp/cand/py/is_valid_email_address.py  $PY/strings/is_valid_email_address.py
fetch /tmp/cand/py/quadratic_probing.py       $PY/data_structures/hashing/quadratic_probing.py
fetch /tmp/cand/py/juggler_sequence.py        $PY/maths/juggler_sequence.py
fetch /tmp/cand/py/n_queens.py                $PY/backtracking/n_queens.py
fetch /tmp/cand/py/radix_sort.py              $PY/sorts/radix_sort.py
fetch /tmp/cand/py/bellman_ford.py            $PY/graphs/bellman_ford.py

CPP=$RAW/C-Plus-Plus/master
fetch /tmp/cand/cpp/heap_sort.cpp             $CPP/sorting/heap_sort.cpp
fetch /tmp/cand/cpp/breadth_first_search.cpp  $CPP/graph/breadth_first_search.cpp
fetch /tmp/cand/cpp/strand_sort.cpp           $CPP/sorting/strand_sort.cpp
fetch /tmp/cand/cpp/numeric_string_sort.cpp   $CPP/sorting/numeric_string_sort.cpp
fetch /tmp/cand/cpp/counting_sort.cpp         $CPP/sorting/counting_sort.cpp
fetch /tmp/cand/cpp/pancake_sort.cpp          $CPP/sorting/pancake_sort.cpp
fetch /tmp/cand/cpp/bogo_sort.cpp             $CPP/sorting/bogo_sort.cpp
fetch /tmp/cand/cpp/kruskal.cpp               $CPP/greedy_algorithms/kruskals_minimum_spanning_tree.cpp
fetch /tmp/cand/cpp/gcd.cpp                   $CPP/math/gcd_of_two_numbers.cpp
fetch /tmp/cand/cpp/radix_sort.cpp            $CPP/sorting/radix_sort.cpp

GO=$RAW/Go/master
fetch /tmp/cand/go/goroutine.go               $GO/concurrency/goroutine.go
fetch /tmp/cand/go/countingsort.go            $GO/sort/countingsort.go
fetch /tmp/cand/go/doublylinkedlist.go        $GO/structure/linkedlist/doublylinkedlist.go
fetch /tmp/cand/go/llshared.go                $GO/structure/linkedlist/shared.go
fetch /tmp/cand/go/longestcommonsubsequence.go $GO/dynamic/longestcommonsubsequence.go
fetch /tmp/cand/go/gcd.go                     $GO/math/gcd.go
fetch /tmp/cand/go/mobius.go                  $GO/math/mobius.go
fetch /tmp/cand/go/arraystack.go              $GO/structure/stack/arraystack.go
fetch /tmp/cand/go/generatepi.go              $GO/concurrency/generatepi.go
fetch /tmp/cand/go/selectionsort.go           $GO/sort/selectionsort.go
fetch /tmp/cand/go/heapsort.go                $GO/math/heapsort.go
fetch /tmp/cand/go/finitefields.go            $GO/math/finitefields.go
