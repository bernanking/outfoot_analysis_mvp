<script setup lang="ts">
import type { AiJob } from "@outfoot/contracts";
import { formatDateTime } from "../patients/patientFormat";
import { jobStateLabel } from "./analysisPresentation";
type HistoryJob = Pick<AiJob, "id" | "createdAt" | "status" | "currentness"> & { provenance: { kind: string } };
defineProps<{ jobs: readonly HistoryJob[]; selectedId: string; busy: boolean; fresh: boolean }>();
defineEmits<{ select: [id: string] }>();
</script>
<template>
  <div v-if="jobs.length" class="form-stack" role="group" aria-label="작업 이력 · 최근 20건">
    <p>작업 이력 · 최근 20건</p>
    <ol class="job-history">
      <li v-for="(job, index) in jobs.slice(0, 5)" :key="job.id">
        <button type="button" class="secondary-button" :data-job-id="job.id" :aria-current="selectedId === job.id ? 'true' : undefined" :disabled="busy" @click="$emit('select', job.id)">
          최근 실행 {{ index + 1 }} · {{ formatDateTime(job.createdAt) }} · {{ jobStateLabel(job.status, job.currentness, fresh).label }}<span v-if="job.provenance.kind === 'MOCK'"> · 합성 mock</span>
        </button>
      </li>
    </ol>
    <details v-if="jobs.length > 5" data-test="older-jobs">
      <summary>이전 실행 {{ jobs.length - 5 }}</summary>
      <ol class="older-job-history" start="6">
        <li v-for="(job, index) in jobs.slice(5)" :key="job.id">
          <button type="button" class="secondary-button" :data-job-id="job.id" :aria-current="selectedId === job.id ? 'true' : undefined" :disabled="busy" @click="$emit('select', job.id)">
            최근 실행 {{ index + 6 }} · {{ formatDateTime(job.createdAt) }} · {{ jobStateLabel(job.status, job.currentness, fresh).label }}<span v-if="job.provenance.kind === 'MOCK'"> · 합성 mock</span>
          </button>
        </li>
      </ol>
    </details>
  </div>
</template>
<style scoped>
.job-history, .older-job-history { display: grid; gap: .5rem; padding-inline-start: 1.5rem; margin: 0; }
button { text-align: start; white-space: normal; overflow-wrap: anywhere; }
button[aria-current="true"] { border-color: var(--color-focus); background: var(--color-selected); }
</style>
