<script setup lang="ts">
import logo from "../../assets/outfoot-logo.png";
import symbol from "../../assets/outfoot-symbol.png";

withDefaults(defineProps<{ symbolOnly?: boolean; alt?: string }>(), { alt: "Outfoot" });
</script>

<template>
  <img
    class="brand-logo"
    :class="{ 'brand-logo--symbol': symbolOnly }"
    :src="symbolOnly ? symbol : logo"
    :width="symbolOnly ? 122 : 584"
    :height="symbolOnly ? 144 : 171"
    :alt="alt"
  >
</template>

<style scoped>
.brand-logo { display: block; width: 146px; max-width: 100%; height: auto; }
.brand-logo--symbol { width: 34px; }
</style>
