
const GITHUB_USERNAME = 'mar-nd';
const POSTS_KEY = 'mar_typing_posts';
const GIST_TOKEN_KEY = 'mar_github_pat';

const PUBLIC_GIST_ID = '51a7b2ffdeb81bedd93b36c95b9ee46b';
const GIST_FILENAME = 'mar-typing-post.json';

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initProjects();
  initMyTyping();
  initContact();
});

/* ==========================================================================
   1. THEME TOGGLE
   ========================================================================== */
function initTheme() {
  const themeBtn = document.querySelector('[data-action="theme"], #theme-toggle');
  const savedTheme = localStorage.getItem('mar_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  themeBtn?.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('mar_theme', next);
  });
}

/* ==========================================================================
   2. PROJECTS: GITHUB FETCH, SORT, GROUP & DOT/TAG GRAPH
   ========================================================================== */
let allRepos = [];
let currentSort = 'stars';
let currentGroup = 'none';
let activeTag = 'all';

async function initProjects() {
  const container = document.getElementById('projects-container');
  if (!container) return;

  bindProjectControls();

  try {
    const cached = sessionStorage.getItem('mar_repos');
    if (cached) {
      allRepos = JSON.parse(cached);
    } else {
      const res = await fetch(`https://api.github.com/users/${GITHUB_USERNAME}/repos?per_page=100`);
      if (!res.ok) throw new Error('GitHub API limit or network error');
      const raw = await res.json();

      allRepos = raw
        .filter(repo => !repo.fork)
        .map(repo => ({
          id: repo.id,
          name: repo.name,
          description: repo.description || 'No description provided.',
          url: repo.html_url,
          stars: repo.stargazers_count,
          updated: new Date(repo.updated_at),
          language: repo.language || 'Other',
          topics: repo.topics || [],
          framework: inferCategory(repo.topics, ['react', 'vue', 'nextjs', 'actix', 'tokio', 'gin', 'fastapi']),
          kind: inferCategory(repo.topics, ['cli', 'security', 'networking', 'devops', 'docs', 'library'])
        }));

      sessionStorage.setItem('mar_repos', JSON.stringify(allRepos));
    }
    renderProjects();
  } catch (err) {
    container.innerHTML = `<p class="error">Could not load repositories: ${err.message}</p>`;
  }
}

function inferCategory(topics, keywords) {
  const match = topics.find(t => keywords.includes(t.toLowerCase()));
  return match ? match.toLowerCase() : 'general';
}

function bindProjectControls() {
  document.querySelectorAll('[data-sort]').forEach(btn => {
    btn.addEventListener('click', e => {
      currentSort = e.target.dataset.sort;
      renderProjects();
    });
  });

  document.querySelectorAll('[data-group]').forEach(btn => {
    btn.addEventListener('click', e => {
      currentGroup = e.target.dataset.group;
      renderProjects();
    });
  });

  document.querySelector('[data-action="clear-filter"]')?.addEventListener('click', () => {
    activeTag = 'all';
    renderProjects();
  });
}

function renderProjects() {
  const container = document.getElementById('projects-container');
  const matchLabel = document.getElementById('match-status');
  if (!container) return;

  let filtered = activeTag === 'all'
    ? [...allRepos]
    : allRepos.filter(r => r.topics.includes(activeTag) || r.language.toLowerCase() === activeTag);

  if (matchLabel) matchLabel.textContent = `match: ${activeTag}`;

  filtered.sort((a, b) => {
    if (currentSort === 'stars') return b.stars - a.stars;
    if (currentSort === 'updated') return b.updated - a.updated;
    return a.name.localeCompare(b.name);
  });

  const grouped = {};
  if (currentGroup === 'none') {
    grouped['All Repositories'] = filtered;
  } else {
    filtered.forEach(repo => {
      const key = repo[currentGroup] || 'Other';
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(repo);
    });
  }

  container.innerHTML = Object.entries(grouped).map(([groupName, repos]) => `
    <div class="repo-group">
      ${currentGroup !== 'none' ? `<h3>${groupName} (${repos.length})</h3>` : ''}
      <div class="repo-dots">
        ${repos.map(repo => {
          const size = Math.min(42, Math.max(12, 12 + Math.sqrt(repo.stars) * 4));
          return `
            <a href="${repo.url}" target="_blank" rel="noopener"
               class="repo-dot"
               style="width:${size}px; height:${size}px;"
               title="${repo.name} ★ ${repo.stars} — ${repo.description}">
            </a>
          `;
        }).join('')}
      </div>
      <ul class="repo-list">
        ${repos.map(repo => `
          <li>
            <a href="${repo.url}" target="_blank" rel="noopener"><strong>${repo.name}</strong></a>
            <span>★ ${repo.stars}</span> · <span>${repo.language}</span>
            <p>${repo.description}</p>
            <div class="tags">
              ${repo.topics.map(t => `<button class="tag-btn" data-tag="${t}">#${t}</button>`).join(' ')}
            </div>
          </li>
        `).join('')}
      </ul>
    </div>
  `).join('');

  container.querySelectorAll('.tag-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      activeTag = e.target.dataset.tag;
      renderProjects();
    });
  });
}

/* ==========================================================================
   3. MY-TYPING: OFFLINE EDITOR + GITHUB GIST PUBLISHING
   ========================================================================== */
async function initMyTyping() {
  const editor = document.getElementById('typing-editor');
  const titleInput = document.getElementById('typing-title');
  const postList = document.getElementById('saved-posts-list');
  const publishedList = document.getElementById('published-posts-list');
  const authStatus = document.getElementById('auth-status');
  if (!editor) return;

  let localDrafts = JSON.parse(localStorage.getItem(POSTS_KEY) || '[]');
  let publishedPosts = [];
  let activePostId = null;

  const updateAuthStatus = () => {
    if (!authStatus) return;
    const hasToken = Boolean(localStorage.getItem(GIST_TOKEN_KEY));
    authStatus.textContent = hasToken
      ? 'authenticated (author mode)'
      : 'guest (offline drafts only)';
  };
  updateAuthStatus();

  async function loadPublishedPosts() {
    try {
      const res = await fetch(`https://api.github.com/gists/${PUBLIC_GIST_ID}?t=${Date.now()}`, {
        headers: { 'Accept': 'application/vnd.github+json' }
      });
      if (!res.ok) return;
      const gist = await res.json();
      const file = gist.files?.[GIST_FILENAME];
      if (file && file.content) {
        publishedPosts = JSON.parse(file.content);
        renderPublishedPosts();
      }
    } catch (err) {
      console.warn('Offline or unable to fetch published posts:', err);
    }
  }

  async function syncToGist(updatedArray) {
    let token = localStorage.getItem(GIST_TOKEN_KEY);
    if (!token) {
      token = prompt('Enter your GitHub Personal Access Token (with "gist" scope):');
      if (!token) return false;
      localStorage.setItem(GIST_TOKEN_KEY, token.trim());
      updateAuthStatus();
    }

    const res = await fetch(`https://api.github.com/gists/${PUBLIC_GIST_ID}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(updatedArray, null, 2)
          }
        }
      })
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        localStorage.removeItem(GIST_TOKEN_KEY);
        updateAuthStatus();
      }
      throw new Error(`GitHub API responded with ${res.status}`);
    }

    publishedPosts = updatedArray;
    renderPublishedPosts();
    return true;
  }

  async function publishCurrentPost() {
    const title = titleInput?.value.trim() || 'Untitled Post';
    const content = editor.value.trim();
    if (!content) return alert('Cannot publish an empty post.');

    await loadPublishedPosts();

    const postEntry = {
      id: activePostId || Date.now().toString(),
      title,
      content,
      publishedAt: new Date().toISOString()
    };

    const nextPosts = [...publishedPosts];
    const existingIdx = nextPosts.findIndex(p => p.id === postEntry.id);
    if (existingIdx > -1) {
      nextPosts[existingIdx] = { ...nextPosts[existingIdx], ...postEntry, updatedAt: new Date().toISOString() };
    } else {
      nextPosts.unshift(postEntry);
    }

    try {
      const ok = await syncToGist(nextPosts);
      if (ok) alert('Published live!');
    } catch (err) {
      alert(`Publish failed: ${err.message}`);
    }
  }

  const saveDraft = () => {
    const title = titleInput?.value.trim() || 'Untitled Draft';
    const content = editor.value;
    if (!content.trim()) return;

    if (activePostId) {
      const idx = localDrafts.findIndex(p => p.id === activePostId);
      if (idx > -1) localDrafts[idx] = { ...localDrafts[idx], title, content, updatedAt: new Date().toISOString() };
    } else {
      activePostId = Date.now().toString();
      localDrafts.unshift({ id: activePostId, title, content, updatedAt: new Date().toISOString() });
    }
    localStorage.setItem(POSTS_KEY, JSON.stringify(localDrafts));
    renderDraftList();
  };

  document.querySelector('[data-action="save-post"]')?.addEventListener('click', saveDraft);
  document.querySelector('[data-action="publish-post"]')?.addEventListener('click', () => {
    saveDraft();
    publishCurrentPost();
  });

  document.querySelector('[data-action="new-post"]')?.addEventListener('click', () => {
    activePostId = null;
    if (titleInput) titleInput.value = '';
    editor.value = '';
    editor.focus();
  });

  document.querySelector('[data-action="export-posts"]')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(localDrafts, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mar-typing-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const importInput = document.getElementById('import-file-input');
  document.querySelector('[data-action="import-posts"]')?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = event => {
      try {
        const imported = JSON.parse(event.target.result);
        if (Array.isArray(imported)) {
          localDrafts = imported;
          localStorage.setItem(POSTS_KEY, JSON.stringify(localDrafts));
          renderDraftList();
        }
      } catch {
        alert('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
  });

  function renderDraftList() {
    if (!postList) return;
    postList.innerHTML = localDrafts.map(p => `
      <li>
        <button data-load-draft="${p.id}">${p.title}</button>
        <small>draft · ${new Date(p.updatedAt).toLocaleDateString()}</small>
      </li>
    `).join('');

    postList.querySelectorAll('[data-load-draft]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = localDrafts.find(p => p.id === btn.dataset.loadDraft);
        if (found) {
          activePostId = found.id;
          if (titleInput) titleInput.value = found.title;
          editor.value = found.content;
        }
      });
    });
  }

  function renderPublishedPosts() {
    if (!publishedList) return;
    const isAuthor = Boolean(localStorage.getItem(GIST_TOKEN_KEY));

    publishedList.innerHTML = publishedPosts.map(p => `
      <article class="published-post">
        <h4>${p.title}</h4>
        <small>${new Date(p.publishedAt).toLocaleDateString()}</small>
        ${isAuthor ? `<button data-delete-published="${p.id}">delete</button>` : ''}
        <p>${p.content.replace(/\n/g, '<br>')}</p>
      </article>
    `).join('');

    publishedList.querySelectorAll('[data-delete-published]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this published post?')) return;
        const filtered = publishedPosts.filter(p => p.id !== btn.dataset.deletePublished);
        try {
          await syncToGist(filtered);
        } catch (err) {
          alert(`Delete failed: ${err.message}`);
        }
      });
    });
  }

  renderDraftList();
  await loadPublishedPosts();
}

/* ==========================================================================
   4. CONTACT FORM HANDLER
   ========================================================================== */
function initContact() {
  const form = document.getElementById('contact-form');
  if (!form) return;

  form.addEventListener('submit', e => {
    e.preventDefault();
    const status = document.getElementById('contact-status');
    if (status) status.textContent = 'Message queued. I will reply within a few days.';
    form.reset();
  });
}
