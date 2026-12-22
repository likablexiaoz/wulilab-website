'use strict';

/*
 * permissions.js — 角色权限矩阵
 * 只读接口（内容、分类、题目、课程）对外公开，不在这里拦截；
 * 这里只约束管理端写操作与内部管理接口。
 */
const ALL = '*';

const ROLES = {
  admin: [ALL],
  teacher: [
    'dashboard:read',
    'content:write',
    'category:write',
    'question:write',
    'animation:write',
    'course:write',
    'announcement:write',
    'question_demo:write',
    'prep:write',
    'class:manage',
    'asset:read',
    'asset:write'
  ],
  student: []
};

function can(role, permission) {
  if (!role) return false;
  const list = ROLES[role];
  if (!list) return false;
  return list.indexOf(ALL) >= 0 || list.indexOf(permission) >= 0;
}

// 按路径 + 方法推导所需权限；返回 null 表示只需要登录。
function required(path, method) {
  if (path === '/api/stats' || path === '/api/dashboard' || path === '/api/dashboard/teaching') return 'dashboard:read';
  if (path.startsWith('/api/users')) return 'user:manage';
  if (path.startsWith('/api/assets')) {
    if (method === 'DELETE') return 'asset:delete';
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') return 'asset:write';
    return 'asset:read';
  }
  if (path === '/api/contents' || path.startsWith('/api/contents/')) {
    if (method === 'DELETE') return 'content:delete';
    if (['POST', 'PUT', 'PATCH'].includes(method)) return 'content:write';
    return null;
  }
  if (path === '/api/categories' || path.startsWith('/api/categories/')) {
    if (method === 'DELETE') return 'category:delete';
    if (['POST', 'PUT', 'PATCH'].includes(method)) return 'category:write';
    return null;
  }
  if (path.startsWith('/api/learning/questions')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return 'question:write';
    return null;
  }
  if (path.startsWith('/api/learning/animations')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return 'animation:write';
    return null;
  }
  if (path.startsWith('/api/courses')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return 'course:write';
    return null;
  }
  if (path.startsWith('/api/announcements')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return 'announcement:write';
    return null;
  }
  if (path.startsWith('/api/question-demos')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
        !/^\/api\/question-demos\/\d+\/(favorite|notes|progress)(\/\d+)?$/.test(path)) {
      return 'question_demo:write';
    }
    return null;
  }
  if (path.startsWith('/api/demo-steps') || path.startsWith('/api/variations')) {
    if (['POST', 'PUT', 'DELETE'].includes(method)) return 'content:write';
    return null;
  }
  if (path.startsWith('/api/prep') || path.startsWith('/api/assignments')) {
    if (['POST', 'PUT', 'DELETE'].includes(method)) return 'prep:write';
    return null;
  }
  if (path.startsWith('/api/class')) return 'class:manage';
  if (path === '/api/indexnow') return 'indexnow:push';
  if (path.startsWith('/api/review')) return 'review:manage';
  if (path.startsWith('/api/backups')) return 'backup:manage';
  return null;
}

module.exports = { ROLES, can, required };
