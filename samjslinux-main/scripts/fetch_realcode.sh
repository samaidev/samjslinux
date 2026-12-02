#!/bin/bash
# 重建 /tmp/realcode 语料 — TheAlgorithms 三仓真实文件
set -u
mkdir -p /tmp/realcode/py /tmp/realcode/cpp /tmp/realcode/go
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
# python 文件: 按仓内真实路径
fetch /tmp/realcode/py/bubble_sort.py        $PY/sorts/bubble_sort.py
fetch /tmp/realcode/py/merge_sort.py         $PY/sorts/merge_sort.py
fetch /tmp/realcode/py/quick_sort.py         $PY/sorts/quick_sort.py
fetch /tmp/realcode/py/sieve_of_eratosthenes.py $PY/maths/sieve_of_eratosthenes.py
fetch /tmp/realcode/py/prime_check.py        $PY/maths/prime_check.py
fetch /tmp/realcode/py/fibonacci.py          $PY/maths/fibonacci.py
fetch /tmp/realcode/py/knuth_morris_pratt.py $PY/strings/knuth_morris_pratt.py
fetch /tmp/realcode/py/minimum_spanning_tree_kruskal.py $PY/graphs/minimum_spanning_tree_kruskal.py
fetch /tmp/realcode/py/longest_common_subsequence.py $PY/dynamic_programming/longest_common_subsequence.py
fetch /tmp/realcode/py/min_cost_string_conversion.py $PY/strings/min_cost_string_conversion.py
fetch /tmp/realcode/py/dijkstra.py           $PY/graphs/dijkstra.py
fetch /tmp/realcode/py/stack_with_doubly_linked_list.py $PY/data_structures/stacks/stack_with_doubly_linked_list.py

CPP=$RAW/C-Plus-Plus/master
fetch /tmp/realcode/cpp/merge_sort.cpp       $CPP/sorting/merge_sort.cpp
fetch /tmp/realcode/cpp/quick_sort.cpp       $CPP/sorting/quick_sort.cpp
fetch /tmp/realcode/cpp/insertion_sort.cpp   $CPP/sorting/insertion_sort.cpp
fetch /tmp/realcode/cpp/bubble_sort.cpp      $CPP/sorting/bubble_sort.cpp
fetch /tmp/realcode/cpp/binary_search_tree.cpp $CPP/data_structures/binary_search_tree.cpp
fetch /tmp/realcode/cpp/dijkstra.cpp         $CPP/graph/dijkstra.cpp

GO=$RAW/Go/master
fetch /tmp/realcode/go/bubblesort.go         $GO/sort/bubblesort.go
fetch /tmp/realcode/go/quicksort.go          $GO/sort/quicksort.go
fetch /tmp/realcode/go/mergesort.go          $GO/sort/mergesort.go
fetch /tmp/realcode/go/insertionsort.go      $GO/sort/insertionsort.go
fetch /tmp/realcode/go/fibonacci.go          $GO/dynamic/fibonacci.go
fetch /tmp/realcode/go/sieve.go              $GO/math/prime/sieve.go
fetch /tmp/realcode/go/knapsack.go           $GO/dynamic/knapsack.go
fetch /tmp/realcode/go/queuelinkedlist.go    $GO/structure/queue/queuelinkedlist.go
fetch /tmp/realcode/go/stackarray.go         $GO/structure/stack/stackarray.go
fetch /tmp/realcode/go/singlylinkedlist.go   $GO/structure/linkedlist/singlylinkedlist.go
fetch /tmp/realcode/go/dijkstra.go           $GO/graph/dijkstra.go
fetch /tmp/realcode/go/graph.go              $GO/graph/graph.go
fetch /tmp/realcode/go/heapsort.go           $GO/sort/heapsort.go
fetch /tmp/realcode/go/llshared.go           $GO/structure/linkedlist/shared.go

echo "--- counts ---"
ls /tmp/realcode/py | wc -l; ls /tmp/realcode/cpp | wc -l; ls /tmp/realcode/go | wc -l
