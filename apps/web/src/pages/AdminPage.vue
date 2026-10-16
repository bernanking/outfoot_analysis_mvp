<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink,useRoute } from 'vue-router';
import AdminUsersPanel from '../components/admin/AdminUsersPanel.vue';
import AdminRecordsPanel from '../components/admin/AdminRecordsPanel.vue';
const route=useRoute(),section=computed(()=>route.path.endsWith('/users')?'users':route.path.endsWith('/audit')?'audit':'records');
</script>
<template>
  <div class="page-stack">
    <div class="page-heading"><div><h1>운영 관리</h1><p>관리자 전용 화면입니다. 사용자 관리는 실제 서버(업무 DB·인증 서버)에 연결되어 있으며 상담 기록·감사 조회·논리삭제도 실제 업무 API로 처리합니다.</p></div></div>
    <nav class="local-tabs" aria-label="운영 관리 화면"><RouterLink to="/admin/users">사용자 관리</RouterLink><RouterLink to="/admin/records/consultations">상담 기록</RouterLink><RouterLink to="/admin/records/audit">감사 기록</RouterLink></nav>
    <AdminUsersPanel v-if="section==='users'" /><AdminRecordsPanel v-else :mode="section" />
  </div>
</template>
