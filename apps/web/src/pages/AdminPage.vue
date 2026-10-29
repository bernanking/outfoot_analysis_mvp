<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink,useRoute } from 'vue-router';
import AdminUsersPanel from '../components/admin/AdminUsersPanel.vue';
import AdminRecordsPanel from '../components/admin/AdminRecordsPanel.vue';
const route=useRoute(),section=computed(()=>route.path.endsWith('/users')?'users':route.path.endsWith('/audit')?'audit':'records');
// 화면마다 한 줄 설명(Task 5). 시스템 용어·작업 코드는 쓰지 않습니다.
const description=computed(()=>({users:'기관의 시술자·관리자 계정을 등록하고 사용 상태를 관리합니다.',records:'기관의 전체 상담과 삭제 기록을 조회합니다.',audit:'주요 업무 행위와 로그인 기록을 조회합니다.'})[section.value]);
</script>
<template>
  <div class="page-stack">
    <div class="page-heading"><div><h1>운영 관리</h1><p>{{ description }}</p></div></div>
    <nav class="local-tabs" aria-label="운영 관리 화면"><RouterLink to="/admin/users">사용자 관리</RouterLink><RouterLink to="/admin/records/consultations">상담 기록</RouterLink><RouterLink to="/admin/records/audit">감사 기록</RouterLink></nav>
    <AdminUsersPanel v-if="section==='users'" /><AdminRecordsPanel v-else :mode="section" />
  </div>
</template>
