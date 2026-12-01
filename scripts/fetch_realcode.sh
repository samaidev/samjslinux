#!/bin/bash
# 重建 /tmp/realcode 语料 — TheAlgorithms 三仓 + gobyexample 并发语料 (共 71 文件)
set -u
mkdir -p /tmp/realcode/py /tmp/realcode/cpp /tmp/realcode/go
RAW=https://raw.githubusercontent.com/TheAlgorithms
GBE=https://raw.githubusercontent.com/mmcgrana/gobyexample/master/examples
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
fetch /tmp/realcode/py/tim_sort.py           $PY/sorts/tim_sort.py
fetch /tmp/realcode/py/breadth_first_search.py $PY/graphs/breadth_first_search.py
fetch /tmp/realcode/py/catalan_number.py     $PY/maths/special_numbers/catalan_number.py
fetch /tmp/realcode/py/levenshtein_distance.py $PY/strings/levenshtein_distance.py
fetch /tmp/realcode/py/counting_sort.py      $PY/sorts/counting_sort.py
fetch /tmp/realcode/py/floyd_warshall.py     $PY/dynamic_programming/floyd_warshall.py
fetch /tmp/realcode/py/is_valid_email_address.py $PY/strings/is_valid_email_address.py
fetch /tmp/realcode/py/quadratic_probing.py  $PY/data_structures/hashing/quadratic_probing.py
fetch /tmp/realcode/py/juggler_sequence.py   $PY/maths/juggler_sequence.py
fetch /tmp/realcode/py/n_queens.py           $PY/backtracking/n_queens.py
fetch /tmp/realcode/py/radix_sort.py         $PY/sorts/radix_sort.py
fetch /tmp/realcode/py/bellman_ford.py       $PY/graphs/bellman_ford.py
fetch /tmp/realcode/py/hash_table.py         $PY/data_structures/hashing/hash_table.py
fetch /tmp/realcode/py/prime_numbers.py      $PY/maths/prime_numbers.py

CPP=$RAW/C-Plus-Plus/master
fetch /tmp/realcode/cpp/merge_sort.cpp       $CPP/sorting/merge_sort.cpp
fetch /tmp/realcode/cpp/quick_sort.cpp       $CPP/sorting/quick_sort.cpp
fetch /tmp/realcode/cpp/insertion_sort.cpp   $CPP/sorting/insertion_sort.cpp
fetch /tmp/realcode/cpp/bubble_sort.cpp      $CPP/sorting/bubble_sort.cpp
fetch /tmp/realcode/cpp/binary_search_tree.cpp $CPP/data_structures/binary_search_tree.cpp
fetch /tmp/realcode/cpp/dijkstra.cpp         $CPP/graph/dijkstra.cpp
fetch /tmp/realcode/cpp/heap_sort.cpp        $CPP/sorting/heap_sort.cpp
fetch /tmp/realcode/cpp/breadth_first_search.cpp $CPP/graph/breadth_first_search.cpp
fetch /tmp/realcode/cpp/strand_sort.cpp      $CPP/sorting/strand_sort.cpp
fetch /tmp/realcode/cpp/numeric_string_sort.cpp $CPP/sorting/numeric_string_sort.cpp
fetch /tmp/realcode/cpp/counting_sort.cpp    $CPP/sorting/counting_sort.cpp
fetch /tmp/realcode/cpp/pancake_sort.cpp     $CPP/sorting/pancake_sort.cpp
fetch /tmp/realcode/cpp/bogo_sort.cpp        $CPP/sorting/bogo_sort.cpp
fetch /tmp/realcode/cpp/kruskal.cpp          $CPP/greedy_algorithms/kruskals_minimum_spanning_tree.cpp
fetch /tmp/realcode/cpp/gcd.cpp              $CPP/math/gcd_recursive_euclidean.cpp
fetch /tmp/realcode/cpp/radix_sort.cpp       $CPP/sorting/radix_sort.cpp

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
fetch /tmp/realcode/go/llshared.go           $GO/structure/linkedlist/shared.go
fetch /tmp/realcode/go/graph.go              $GO/graph/graph.go
fetch /tmp/realcode/go/heapsort.go           $GO/sort/heapsort.go
fetch /tmp/realcode/go/dijkstra.go           $GO/graph/dijkstra.go

# gobyexample 并发系列 — goroutine 调度压测 (generators.go 已从上游移除)
for ex in goroutines channel-synchronization channel-directions range-over-channels closing-channels non-blocking-channel-operations select timeouts timers waitgroups mutexes worker-pools rate-limiting stateful-goroutines tickers; do
  fetch /tmp/realcode/go/gbe_$ex.go $GBE/$ex/$ex.go
done
