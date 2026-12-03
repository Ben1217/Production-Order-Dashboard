<script setup>
import { computed, useId } from 'vue';
import { PAGE_SIZE_OPTIONS } from '../constants/pagination.js';

const props = defineProps({
  page: {
    type: Number,
    required: true,
  },
  pageSize: {
    type: Number,
    required: true,
  },
  totalItems: {
    type: Number,
    required: true,
  },
  totalPages: {
    type: Number,
    required: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['page-change', 'page-size-change']);

const pageSizeId = useId();
const numberFormat = new Intl.NumberFormat('en-US');

const isFirstPage = computed(() => props.page <= 1);
const isLastPage = computed(() => props.page >= props.totalPages);
const rangeStart = computed(() => (props.page - 1) * props.pageSize + 1);
const rangeEnd = computed(() => Math.min(props.page * props.pageSize, props.totalItems));

function format(value) {
  return numberFormat.format(value);
}

function goTo(page) {
  if (props.disabled || page === props.page) return;
  emit('page-change', page);
}

function handlePageSizeChange(event) {
  emit('page-size-change', Number(event.target.value));
}
</script>

<template>
  <nav v-if="totalItems > 0" class="pagination" aria-label="Order list pages">
    <p class="pagination__range" data-testid="pagination-range">
      Showing {{ format(rangeStart) }}–{{ format(rangeEnd) }} of {{ format(totalItems) }}
      {{ totalItems === 1 ? 'order' : 'orders' }}
    </p>

    <div class="pagination__controls">
      <label class="pagination__size" :for="pageSizeId">Rows per page</label>
      <select
        :id="pageSizeId"
        class="pagination__select"
        :value="pageSize"
        :disabled="disabled"
        @change="handlePageSizeChange"
      >
        <option v-for="size in PAGE_SIZE_OPTIONS" :key="size" :value="size">{{ size }}</option>
      </select>

      <div class="pagination__buttons">
        <button
          type="button"
          class="pagination__btn"
          data-testid="pagination-first"
          aria-label="First page"
          :disabled="disabled || isFirstPage"
          @click="goTo(1)"
        >
          <span aria-hidden="true">«</span>
        </button>
        <button
          type="button"
          class="pagination__btn"
          data-testid="pagination-prev"
          :disabled="disabled || isFirstPage"
          @click="goTo(page - 1)"
        >
          Previous
        </button>
        <span class="pagination__page">Page {{ format(page) }} of {{ format(totalPages) }}</span>
        <button
          type="button"
          class="pagination__btn"
          data-testid="pagination-next"
          :disabled="disabled || isLastPage"
          @click="goTo(page + 1)"
        >
          Next
        </button>
        <button
          type="button"
          class="pagination__btn"
          data-testid="pagination-last"
          aria-label="Last page"
          :disabled="disabled || isLastPage"
          @click="goTo(totalPages)"
        >
          <span aria-hidden="true">»</span>
        </button>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem 1.25rem;
  flex-wrap: wrap;
  padding: 0.25rem 0.1rem;
  font-size: 0.85rem;
  color: #334155;
}

.pagination__range {
  margin: 0;
  font-variant-numeric: tabular-nums;
}

.pagination__controls {
  display: flex;
  align-items: center;
  gap: 0.5rem 0.9rem;
  flex-wrap: wrap;
}

.pagination__size {
  font-weight: 600;
}

.pagination__select {
  padding: 0.35rem 0.5rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font: inherit;
  color: #0f172a;
}

.pagination__buttons {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.pagination__btn {
  min-width: 2.25rem;
  padding: 0.38rem 0.7rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font: inherit;
  font-weight: 600;
  color: #0f172a;
  cursor: pointer;
}

.pagination__btn:hover:not(:disabled) {
  background: #f8fafc;
}

.pagination__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.pagination__page {
  padding: 0 0.35rem;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
