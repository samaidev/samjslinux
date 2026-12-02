#!/bin/bash
# 扩展 C++ 真实语料 — 更多领域 (字符串/数学/数据结构/DP)
set -u
mkdir -p /tmp/realcode/cpp2
RAW=https://raw.githubusercontent.com/TheAlgorithms/C-Plus-Plus/master
fetch() {
  local dest="$1" url="$2"
  if curl -sfL --max-time 30 "$url" -o "$dest" 2>/dev/null && [ -s "$dest" ]; then
    echo "OK   $dest"
  else
    echo "FAIL $url"
    rm -f "$dest"
  fi
}
fetch /tmp/realcode/cpp2/shell_sort.cpp          $RAW/sorting/shell_sort.cpp
fetch /tmp/realcode/cpp2/selection_sort.cpp      $RAW/sorting/selection_sort.cpp
fetch /tmp/realcode/cpp2/binary_exponentiation.cpp $RAW/math/binary_exponentiation.cpp
fetch /tmp/realcode/cpp2/factorial.cpp           $RAW/math/factorial.cpp
fetch /tmp/realcode/cpp2/knuth_morris_pratt.cpp  $RAW/strings/knuth_morris_pratt.cpp
fetch /tmp/realcode/cpp2/z_function.cpp          $RAW/strings/z_function.cpp
fetch /tmp/realcode/cpp2/trie_tree.cpp           $RAW/data_structures/trie_tree.cpp
fetch /tmp/realcode/cpp2/queue_using_array.cpp   $RAW/data_structures/queue_using_array.cpp
fetch /tmp/realcode/cpp2/stack_using_array.cpp   $RAW/data_structures/stack_using_array.cpp
fetch /tmp/realcode/cpp2/moore_voting.cpp        $RAW/math/moore_voting_algorithm.cpp
fetch /tmp/realcode/cpp2/josephus.cpp            $RAW/math/josephus_problem.cpp
fetch /tmp/realcode/cpp2/armstrong_number.cpp    $RAW/math/armstrong_number.cpp
mkdir -p /tmp/realcode/cpp2
