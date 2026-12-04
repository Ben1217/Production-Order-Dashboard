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
        class="input pagination__select"
        :value="pageSize"
        :disabled="disabled"
        @change="handlePageSizeChange"
      >
        <option v-for="size in PAGE_SIZE_OPTIONS" :key="size" :value="size">{{ size }}</option>
      </select>

      <div class="pagination__buttons">
        <button
          type="button"
          class="btn btn--secondary pagination__btn"
          data-testid="pagination-first"
          aria-label="First page"
          :disabled="disabled || isFirstPage"
          @click="goTo(1)"
        >
          <span aria-hidden="true">«</span>
        </button>
        <button
          type="button"
          class="btn btn--secondary pagination__btn"
          data-testid="pagination-prev"
          :disabled="disabled || isFirstPage"
          @click="goTo(page - 1)"
        >
          Previous
        </button>
        <span class="pagination__page">Page {{ format(page) }} of {{ format(totalPages) }}</span>
        <button
          type="button"
          class="btn btn--secondary pagination__btn"
          data-testid="pagination-next"
          :disabled="disabled || isLastPage"
          @click="goTo(page + 1)"
        >
          Next
        </button>
        <button
          type="button"
          class="btn btn--secondary pagination__btn"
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
  gap: var(--space-3) var(--space-5);
  flex-wrap: wrap;
  padding: var(--space-1) 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.pagination__range {
  margin: 0;
  font-variant-numeric: tabular-nums;
}

.pagination__controls {
  display: flex;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  flex-wrap: wrap;
}

.pagination__size {
  font-weight: 600;
  color: var(--color-text);
}

.pagination__select {
  width: auto;
}

.pagination__buttons {
  display: flex;
  /* Wraps on narrow phones, or when page numbers run long ("Page 1,000 of 10,000"). */
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.pagination__btn {
  min-width: var(--control-height);
  padding: 0 var(--space-3);
}

.pagination__page {
  padding: 0 var(--space-1);
  white-space: nowrap;
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
}

/* Phones: the range on its own line, then the controls centred beneath it. */
@media (max-width: 640px) {
  .pagination {
    flex-direction: column;
    align-items: stretch;
    text-align: center;
  }

  .pagination__controls,
  .pagination__buttons {
    justify-content: center;
  }
}
</style>
