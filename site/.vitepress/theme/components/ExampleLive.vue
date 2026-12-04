<script setup lang="ts">
/**
 * One example running live in SayShape's default system theme, following the
 * site's light/dark switch. Used by the gallery's cards and its open view.
 */
import { ref } from "vue";
import type { Example } from "../../../examples/catalog";
import { useSayShape } from "../sayshape/useSayShape";
import { onHostEvents, type HostEvent } from "../sayshape/events";

const props = defineProps<{ example: Example; eager?: boolean }>();
const emit = defineEmits<{ event: [e: HostEvent] }>();

const root = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);

const { sayshape, failed } = useSayShape(canvas, (l) => {
  const off = onHostEvents(l, (e) => emit("event", e));
  l.setSpec(props.example.spec);
  return off;
}, { lazy: props.eager ? undefined : root, today: "2026-10-21", images: true });

defineExpose({ reset: () => sayshape.value?.setSpec(props.example.spec, { resetState: true }) });
</script>

<template>
  <div ref="root" class="xl">
    <div class="sayshape-canvas-wrap"><canvas ref="canvas" :aria-label="`${example.title}, running live on a canvas`"></canvas></div>
    <p v-if="failed" class="sayshape-live__failed">Couldn't start: {{ failed }}</p>
  </div>
</template>

<style scoped>
.xl { padding: 14px; background-color: var(--vp-c-bg-soft); background-image: radial-gradient(color-mix(in srgb, var(--vp-c-divider) 70%, transparent) 1px, transparent 1px); background-size: 14px 14px }
.xl canvas { display: block; border-radius: 10px }
</style>
