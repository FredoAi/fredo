REM Reference companion launch -- reconstructed, sanitized. Spec #3281, ST-1.
REM
REM PROVENANCE: transcribed from the maintainer's screenshot; no text file exists.
REM Nothing here was recovered from the repository, because no .bat was ever
REM committed (git history has zero hits for E4B / b10689 / bin-win-cuda).
REM
REM CROSS-CHECK: this repository's own F-33 receipt --
REM   .opencode/tests/llama-setup/functional.md:637  (18/18 identical flags,
REM                                                    alias Gemma-4-E2B)
REM   .opencode/tests/llama-setup/functional.md:665  (round-3 correction: the
REM                                                    switch is the BARE
REM                                                    --kv-unified, no value)
REM
REM The model paths below are the E4B trio exactly as transcribed. Every measured
REM comparison arm runs the pinned E2B bytes, so the machine twin
REM (reference-launch.json) carries the same argv with {model} / {mmproj} / {mtp}
REM placeholders. The flag tokens are a RECORD: none of them may be "fixed" here.
REM
REM Runtime of this record: llama.cpp b10689, CUDA 13.3, Gemma-4-E4B.

.\bin\llama-b10689-bin-win-cuda-13.3-x64\llama-server.exe ^
--model gguf\Gemma-4-E4B\gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf ^
--mmproj gguf\Gemma-4-E4B\mmproj-BF16.gguf ^
--model-draft gguf\Gemma-4-E4B\mtp-gemma-4-E4B-it-Q4_0.gguf ^
--spec-type draft-mtp ^
--spec-draft-n-max 2 ^
--fit off ^
--load-mode none ^
--gpu-layers all ^
--threads 6 ^
--threads-batch 12 ^
--reasoning on ^
--ctx-size 131072 ^
--temp 1.0 ^
--top-p 0.95 ^
--top-k 64 ^
--parallel 1 ^
--kv-unified ^
--log-verbosity 4 ^
--alias Gemma-4-E4B
