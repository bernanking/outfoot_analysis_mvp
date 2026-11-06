<script setup lang="ts" generic="T extends { id: string }">
import { RouterLink, type RouteLocationRaw } from "vue-router";
withDefaults(defineProps<{
  rows: T[]; columns: Array<{ key: string; label: string; class?: string }>;
  rowTo?: (row: T) => RouteLocationRaw;
  nextAction?: (row: T) => { label: string; to: RouteLocationRaw } | null;
  cards?: boolean; label?: string;
}>(), { cards: true, label: "목록", nextAction: undefined, rowTo: undefined });
defineSlots<{
  [name: `cell-${string}`]: ((props: { row: T }) => unknown) | undefined;
  card?(props: { row: T }): unknown;
  primary?(props: { row: T }): unknown;
}>();
const value = (row: T, key: string) => String((row as Record<string, unknown>)[key] ?? "");
</script>

<template>
  <div class="data-list" :class="{ 'data-list--responsive': cards }">
    <div class="table-scroll" :class="{ 'desktop-only': cards }">
      <table class="data-table" :aria-label="label">
        <thead><tr><th v-for="column in columns" :key="column.key" scope="col" :class="column.class">{{ column.label }}</th><th v-if="nextAction" scope="col">다음 행동</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td v-for="(column, index) in columns" :key="column.key" :class="[column.class, { 'primary-cell': index === 0 }]">
              <slot v-if="index === 0 && $slots.primary" name="primary" :row="row" />
              <RouterLink v-else-if="index === 0 && rowTo" class="row-link" :to="rowTo(row)"><slot :name="`cell-${column.key}`" :row="row">{{ value(row, column.key) }}</slot></RouterLink>
              <slot v-else :name="`cell-${column.key}`" :row="row">{{ value(row, column.key) }}</slot>
            </td>
            <td v-if="nextAction" class="next-cell"><RouterLink v-if="nextAction(row)" class="next-action text-link" :to="nextAction(row)!.to">{{ nextAction(row)!.label }}</RouterLink></td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul v-if="cards" class="record-cards mobile-only" :aria-label="label">
      <li v-for="row in rows" :key="row.id" class="record-card">
        <slot v-if="$slots.primary" name="primary" :row="row" />
        <RouterLink v-else-if="rowTo" class="row-link" :to="rowTo(row)"><slot name="card" :row="row"><slot :name="`cell-${columns[0]?.key}`" :row="row">{{ value(row, columns[0]?.key ?? '') }}</slot></slot></RouterLink>
        <slot v-else name="card" :row="row">{{ value(row, columns[0]?.key ?? '') }}</slot>
        <RouterLink v-if="nextAction?.(row)" class="next-action text-link" :to="nextAction(row)!.to">{{ nextAction(row)!.label }}</RouterLink>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.data-list, .table-scroll { min-width: 0; max-width: 100%; }
.table-scroll { overflow-x: auto; }
.data-table { min-width: 0; }
.data-list:not(.data-list--responsive) .data-table { min-width: 720px; }
tbody tr, .record-card { position: relative; isolation: isolate; }
.row-link { display: block; min-height: 44px; align-content: center; color: inherit; text-decoration: none; overflow-wrap: anywhere; }
.row-link::after { content: ""; position: absolute; inset: 0; z-index: 0; }
.row-link:focus-visible::after { outline: 3px solid var(--color-teal); outline-offset: -3px; border-radius: 4px; }
.next-action { position: relative; z-index: 1; display: inline-flex; align-items: center; min-height: 44px; }
.next-cell { white-space: nowrap; }
.data-table td { overflow-wrap: anywhere; }
.record-card { grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
.record-card > .next-action { justify-self: start; }
.record-card :deep(p) { margin: 8px 0; }
.data-list :deep(.list-tablet-detail) { display: none; }
@media (768px <= width < 1024px) {
  .data-list--responsive .compact { display: none; }
  .data-list--responsive :deep(.list-tablet-detail) { display: block; margin-top: 4px; color: var(--color-muted); font-size: var(--text-sm); }
  .data-list--responsive .data-table th, .data-list--responsive .data-table td { padding-inline: 8px; }
}
</style>
