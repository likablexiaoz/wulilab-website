/*
 * seo.js — 前台 SEO 元信息与结构化数据统一注入
 * 不改变页面视觉与功能；所有 JSON-LD 均为页面已有内容的语义表达。
 */
(function () {
  'use strict';
  var base = location.origin;
  var path = location.pathname;
  var params = new URLSearchParams(location.search);

  function abs(p) {
    if (/^https?:\/\//i.test(p || '')) return p;
    return base + (p && p.charAt(0) === '/' ? p : '/' + (p || ''));
  }
  function setAttr(selector, attr, value) {
    var el = document.querySelector(selector);
    if (el && value) el.setAttribute(attr, value);
  }
  function setMeta(name, value, isProperty) {
    if (!value) return;
    var key = isProperty ? 'property' : 'name';
    var el = document.querySelector('meta[' + key + '="' + name + '"]');
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(key, name);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  }
  // 按页面类型生成规范地址：详情页已是 /<type>/<编号>-<slug>，列表页去掉筛选参数
  function canonicalPath() {
    if (path === '/index.html') return '/';
    if (path === '/demo.html') return '/demo';
    if (path === '/course.html') return '/courses';
    if (path === '/learn.html') return '/learn';
    if (path === '/notices.html') return '/notices';
    if (path === '/category.html') return '/category';
    return String(path || '/').replace(/\/+$/, '') || '/';
  }
  function setCanonical() {
    var url = abs(canonicalPath());
    setAttr('link[rel="canonical"]', 'href', url);
    setMeta('og:url', url, true);
  }

  // 注入或替换 JSON-LD：type 决定 script id，data 为结构化数据对象
  function inject(type, data) {
    var id = 'seo-ld-' + type;
    var old = document.getElementById(id);
    if (old) old.parentNode.removeChild(old);
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = id;
    s.textContent = JSON.stringify(data);
    document.head.appendChild(s);
  }

  function breadcrumb() {
    var items = Array.prototype.slice.call(document.querySelectorAll('.crumb ol li'));
    if (!items.length) return;
    var list = items.map(function (li, i) {
      var a = li.querySelector('a');
      var name = (li.textContent || '').trim();
      return {
        '@type': 'ListItem',
        position: i + 1,
        name: name,
        item: a ? abs(a.getAttribute('href')) : abs(canonicalPath())
      };
    });
    inject('breadcrumb', {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list
    });
  }

  function itemList(id, selectors, name) {
    var links = [];
    selectors.forEach(function (sel) {
      Array.prototype.forEach.call(document.querySelectorAll(sel + ' a[href]'), function (a) {
        var title = (a.textContent || '').trim();
        if (title && links.length < 30 && !links.some(function (x) { return x.url === abs(a.getAttribute('href')); })) {
          links.push({ '@type': 'ListItem', position: links.length + 1, name: title, url: abs(a.getAttribute('href')) });
        }
      });
    });
    if (!links.length) return;
    inject('itemlist-' + id, {
      '@context': 'https://schema.org', '@type': 'ItemList', name: name, itemListElement: links
    });
  }

  function baseMeta() {
    setMeta('og:title', document.title, true);
    var desc = document.querySelector('meta[name="description"]');
    if (desc) setMeta('og:description', desc.getAttribute('content'), true);
  }

  // 读取描述元信息，缺失时回退为空串，避免脚本因 DOM 差异中断
  function metaDescription() {
    var m = document.querySelector('meta[name="description"]');
    return m ? (m.getAttribute('content') || '') : '';
  }

  // 必应站点验证：在环境变量 BING_VERIFICATION_CODE 中配置后自动注入
  function loadBingVerification() {
    if (!window.fetch) return;
    fetch('/api/seo/config').then(function (r) { return r.json(); }).then(function (j) {
      var code = j && j.code === 0 && j.data && j.data.bingVerification;
      if (!code) return;
      var meta = document.querySelector('meta[name="msvalidate.01"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'msvalidate.01');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', code);
    }).catch(function () { /* 验证码缺失不影响站点 */ });
  }

  function initStatic() {
    setCanonical();
    baseMeta();
    breadcrumb();

    if (path === '/' || path === '/index.html') {
      inject('website', {
        '@context': 'https://schema.org', '@type': 'WebSite',
        name: '物理动画实验室 · 1000+ 在线动画', url: abs('/'), inLanguage: 'zh-CN',
        potentialAction: {
          '@type': 'SearchAction',
          target: abs('/category') + '?keyword={search_term_string}',
          'query-input': 'required name=search_term_string'
        }
      });
    }

    if (path === '/demo') {
      var demoTitle = document.getElementById('demoTitle');
      inject('learningresource', {
        '@context': 'https://schema.org', '@type': 'LearningResource',
        name: demoTitle ? demoTitle.textContent.trim() : document.title,
        description: metaDescription(),
        learningResourceType: 'interactive animation', educationalLevel: '高中',
        inLanguage: 'zh-CN', url: abs(canonicalPath())
      });
    }

    if (path === '/course.html') {
      var detailTitle = document.getElementById('detailTitle');
      inject('course', {
        '@context': 'https://schema.org', '@type': 'Course',
        name: detailTitle ? detailTitle.textContent.trim() : document.title,
        description: metaDescription(),
        inLanguage: 'zh-CN', url: abs(canonicalPath())
      });
    }
  }

  function initLists() {
    var map = {
      '/': [['home', ['#featureHubGrid'], '首页功能入口']],
      '/index.html': [['home', ['#featureHubGrid'], '首页功能入口']],
      '/category': [['category', ['#contentList'], '物理动画演示列表']],
      '/courses': [['courses', ['#courseList'], '高中物理课程列表']],
      '/notices': [['notices', ['#noticeList'], '教学公告列表']]
    };
    var configs = map[path];
    if (!configs) return;
    configs.forEach(function (c) { itemList(c[0], c[1], c[2]); });
    function listsReady() {
      return configs.every(function (c) {
        return c[1].every(function (sel) {
          var box = document.querySelector(sel);
          return box && box.querySelectorAll('a, .tile, .item-card').length > 0;
        });
      });
    }
    var observer = new MutationObserver(function () {
      configs.forEach(function (c) { itemList(c[0], c[1], c[2]); });
      if (listsReady()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { observer.disconnect(); }, 30000);
  }

  // 接收详情数据，更新标题/描述/canonical 与 LearningResource 或 Course 结构化数据
  function updateDetail(data, type) {
    if (!data) return;
    var title = data.title || document.title;
    var description = data.description || data.summary || '';
    if (data.title) document.title = data.title + ' · 物理动画实验室';
    setMeta('og:title', document.title, true);
    setMeta('twitter:title', document.title);
    if (description) {
      setMeta('description', description.slice(0, 160));
      setMeta('og:description', description.slice(0, 160), true);
      setMeta('twitter:description', description.slice(0, 160));
    }
    setCanonical();
    if (type === 'demo') {
      inject('learningresource', {
        '@context': 'https://schema.org', '@type': 'LearningResource',
        name: data.title, description: description,
        learningResourceType: 'interactive animation', educationalLevel: '高中',
        inLanguage: 'zh-CN', url: abs(canonicalPath())
      });
      breadcrumb();
    } else if (type === 'course') {
      inject('course', {
        '@context': 'https://schema.org', '@type': 'Course',
        name: data.title, description: description, inLanguage: 'zh-CN', url: abs(canonicalPath())
      });
      breadcrumb();
    }
  }

  window.SEO = { setCanonical: setCanonical, updateDetail: updateDetail, inject: inject };
  document.addEventListener('seo:content', function (e) {
    updateDetail(e.detail && e.detail.data, e.detail && e.detail.type);
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { initStatic(); initLists(); loadBingVerification(); });
  } else { initStatic(); initLists(); loadBingVerification(); }
})();
