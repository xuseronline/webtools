// ============================================
// DNS & Domain Lookup Tool - Application Logic
// ============================================

// State Management
const state = {
  currentDomain: '',
  results: {},
  activeTab: null,
  theme: localStorage.getItem('theme') || 'light',
  history: JSON.parse(localStorage.getItem('searchHistory') || '[]')
};

// DNS Providers for multi-location checking
const DNS_PROVIDERS = {
  google: {
    name: 'Google DNS',
    endpoint: 'https://dns.google/resolve',
    location: 'Global (USA)'
  },
  cloudflare: {
    name: 'Cloudflare DNS',
    endpoint: 'https://cloudflare-dns.com/dns-query',
    location: 'Global (Multi-CDN)'
  },
  quad9: {
    name: 'Quad9 DNS',
    endpoint: 'https://dns.quad9.net/dns-query',
    location: 'Global (Switzerland)'
  },
  adguard: {
    name: 'AdGuard DNS',
    endpoint: 'https://dns.adguard-dns.com/dns-query',
    location: 'Global (Cyprus)'
  }
};

// ============================================
// Initialization
// ============================================

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initEventListeners();
  loadHistory();
});

function initTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  updateThemeIcon();
}

function updateThemeIcon() {
  const sunIcon = document.getElementById('sunIcon');
  const moonIcon = document.getElementById('moonIcon');

  if (state.theme === 'dark') {
    sunIcon.classList.add('hidden');
    moonIcon.classList.remove('hidden');
  } else {
    sunIcon.classList.remove('hidden');
    moonIcon.classList.add('hidden');
  }
}

function initEventListeners() {
  // Theme toggle
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);

  // Action buttons
  document.querySelectorAll('.action-btn').forEach(btn => {
    btn.addEventListener('click', handleAction);
  });

  // Domain input - Enter key
  document.getElementById('domainInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      const firstBtn = document.querySelector('.action-btn');
      if (firstBtn) firstBtn.click();
    }
  });

  // Export and Clear buttons
  document.getElementById('exportBtn').addEventListener('click', exportResults);
  document.getElementById('clearBtn').addEventListener('click', clearResults);
}

// ============================================
// Theme Management
// ============================================

function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem('theme', state.theme);
  updateThemeIcon();
}

// ============================================
// Action Handler
// ============================================

async function handleAction(e) {
  const btn = e.currentTarget;
  const type = btn.dataset.type;
  const domain = document.getElementById('domainInput').value.trim();

  if (!domain) {
    showError('Please enter a domain name or IP address');
    return;
  }

  // Validate input
  if (!isValidDomain(domain) && !isValidIP(domain)) {
    showError('Please enter a valid domain name or IP address');
    return;
  }

  state.currentDomain = domain;

  // Add loading state to button
  btn.classList.add('loading');
  btn.disabled = true;

  try {
    showLoading(type);

    switch (type) {
      case 'A':
      case 'AAAA':
      case 'MX':
      case 'CNAME':
      case 'NS':
      case 'SOA':
      case 'TXT':
        await lookupDNS(domain, type);
        break;
      case 'PTR':
        // PTR can work with both IPs and domains
        await reverseDNS(domain);
        break;
      case 'WHOIS':
        await lookupWhois(domain);
        break;
      case 'IP_WHOIS':
        await lookupIPWhois(domain);
        break;
      case 'ALL_RECORDS':
        await lookupAllRecords(domain);
        break;
      case 'PROPAGATION':
        await checkPropagation(domain);
        break;
      case 'REVERSE':
        await reverseDNS(domain);
        break;
      case 'PING':
        await pingHost(domain);
        break;
      case 'TRACEROUTE':
        await traceroute(domain);
        break;
    }

    addToHistory(domain, type);
    saveHistory();

  } catch (error) {
    showError(`Error: ${error.message}`);
  } finally {
    btn.classList.remove('loading');
    btn.disabled = false;
  }
}

// ============================================
// DNS Lookup Functions
// ============================================

async function lookupDNS(domain, type, provider = 'google') {
  const providerInfo = DNS_PROVIDERS[provider];
  const url = `${providerInfo.endpoint}?name=${encodeURIComponent(domain)}&type=${type}`;

  const headers = provider === 'cloudflare'
    ? { 'Accept': 'application/dns-json' }
    : {};

  try {
    const response = await fetch(url, { headers });

    if (!response.ok) {
      throw new Error(`DNS lookup failed: ${response.statusText}`);
    }

    const data = await response.json();

    if (!state.results[type]) {
      state.results[type] = {};
    }

    state.results[type][provider] = {
      provider: providerInfo.name,
      location: providerInfo.location,
      data: data,
      timestamp: new Date().toISOString()
    };

    displayResults(type);

  } catch (error) {
    throw new Error(`Failed to lookup ${type} record: ${error.message}`);
  }
}

async function lookupAllRecords(domain) {
  const types = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'SOA', 'CNAME'];
  const promises = types.map(type =>
    lookupDNS(domain, type).catch(err => {
      console.error(`Failed to lookup ${type}:`, err);
      return null;
    })
  );

  await Promise.all(promises);

  // Display the first available result
  const firstType = types.find(type => state.results[type]);
  if (firstType) {
    displayResults(firstType);
  }
}

async function checkPropagation(domain) {
  showLoading('PROPAGATION');

  // Check A records from all providers
  const providers = Object.keys(DNS_PROVIDERS);

  for (const provider of providers) {
    try {
      document.getElementById('loadingMessage').textContent = `Checking ${DNS_PROVIDERS[provider].name}...`;
      await lookupDNS(domain, 'A', provider);
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 200));
    } catch (err) {
      console.error(`Failed ${provider}:`, err);
    }
  }

  displayResults('A');
}

async function reverseDNS(domain) {
  let ip = domain;

  // If domain name is provided instead of IP, resolve it first
  if (!isValidIP(domain)) {
    document.getElementById('loadingMessage').textContent = 'Resolving domain to IP first...';

    try {
      // Look up A record first
      await lookupDNS(domain, 'A');
      const data = state.results['A']?.google?.data;

      if (data?.Answer?.[0]?.data) {
        ip = data.Answer[0].data;
        document.getElementById('loadingMessage').textContent = `Got IP ${ip}, performing reverse DNS...`;
      } else {
        throw new Error('Could not resolve domain to IP address');
      }
    } catch (error) {
      throw new Error(`Failed to resolve domain: ${error.message}`);
    }
  }

  // Convert IP to reverse DNS format (e.g., 8.8.8.8 -> 8.8.8.8.in-addr.arpa)
  // For PTR, we need to query the reverse format, but Google DNS handles this
  try {
    await lookupDNS(ip, 'PTR');
  } catch (error) {
    // If PTR fails, still show the result
    if (!state.results['PTR']) {
      state.results['PTR'] = {};
    }
    state.results['PTR']['google'] = {
      provider: 'Google DNS',
      location: 'Global (USA)',
      data: { Answer: [] },
      timestamp: new Date().toISOString(),
      error: error.message
    };
    displayResults('PTR');
  }
}

// ============================================
// WHOIS Lookup Functions
// ============================================

async function lookupWhois(domain) {
  try {
    // Clean domain - remove protocol and www if present
    const cleanDomain = domain.replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0];

    // Try using RDAP (Registration Data Access Protocol) - more modern than WHOIS
    // First, we'll try a simple approach using a WHOIS lookup service
    const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(cleanDomain)}`);

    if (response.ok) {
      const data = await response.json();

      // Parse RDAP response
      const whoisInfo = {
        domain: cleanDomain,
        status: data.status || [],
        created: data.events?.find(e => e.eventAction === 'registration')?.eventDate || 'N/A',
        updated: data.events?.find(e => e.eventAction === 'last changed')?.eventDate || 'N/A',
        expires: data.events?.find(e => e.eventAction === 'expiration')?.eventDate || 'N/A',
        registrar: data.entities?.find(e => e.roles?.includes('registrar'))?.vcardArray?.[1]?.find(v => v[0] === 'fn')?.[3] || 'N/A',
        nameservers: data.nameservers?.map(ns => ns.ldhName).join(', ') || 'N/A'
      };

      state.results['WHOIS'] = {
        google: {
          provider: 'RDAP Service',
          data: whoisInfo,
          rawData: data,
          timestamp: new Date().toISOString()
        }
      };
      displayResults('WHOIS');
    } else {
      throw new Error('RDAP lookup failed');
    }
  } catch (error) {
    console.error('WHOIS lookup error:', error);
    // If WHOIS API fails, show DNS-based info
    await showBasicDomainInfo(domain);
  }
}

async function lookupIPWhois(domain) {
  let ip = domain;

  // If domain name provided, resolve to IP first
  if (!isValidIP(domain)) {
    const aRecord = await lookupDNS(domain, 'A');
    const data = state.results['A']?.google?.data;
    if (data?.Answer?.[0]?.data) {
      ip = data.Answer[0].data;
    } else {
      throw new Error('Could not resolve domain to IP');
    }
  }

  try {
    // Using ip-api.com (free for non-commercial use)
    const response = await fetch(`http://ip-api.com/json/${ip}`);

    if (response.ok) {
      const data = await response.json();
      state.results['IP_WHOIS'] = {
        google: {
          provider: 'IP Geolocation Service',
          data: data,
          timestamp: new Date().toISOString()
        }
      };
      displayResults('IP_WHOIS');
    } else {
      throw new Error('IP WHOIS lookup failed');
    }
  } catch (error) {
    throw new Error(`IP WHOIS error: ${error.message}`);
  }
}

async function showBasicDomainInfo(domain) {
  // Fallback: Get basic info from DNS records
  await lookupAllRecords(domain);

  state.results['WHOIS'] = {
    google: {
      provider: 'Basic Domain Info (DNS-based)',
      data: {
        domain: domain,
        note: 'WHOIS API unavailable. Showing DNS-based information.',
        records: state.results
      },
      timestamp: new Date().toISOString()
    }
  };
  displayResults('WHOIS');
}

// ============================================
// Display Functions
// ============================================

function showLoading(type) {
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('loadingState').classList.remove('hidden');
  document.getElementById('resultsContent').classList.remove('active');

  const messages = {
    'A': 'Looking up A records...',
    'AAAA': 'Looking up IPv6 addresses...',
    'MX': 'Checking mail servers...',
    'CNAME': 'Checking canonical names...',
    'NS': 'Looking up nameservers...',
    'SOA': 'Checking zone authority...',
    'TXT': 'Fetching TXT records...',
    'PTR': 'Performing reverse DNS lookup...',
    'WHOIS': 'Fetching WHOIS information...',
    'IP_WHOIS': 'Looking up IP information...',
    'ALL_RECORDS': 'Fetching all DNS records...',
    'PROPAGATION': 'Checking DNS propagation across multiple locations...',
    'REVERSE': 'Performing reverse DNS lookup...',
    'PING': 'Pinging host...',
    'TRACEROUTE': 'Checking traceroute...'
  };

  document.getElementById('loadingMessage').textContent = messages[type] || 'Processing...';
}

function displayResults(type) {
  document.getElementById('loadingState').classList.add('hidden');
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('resultsContent').classList.add('active');

  document.getElementById('exportBtn').style.display = 'block';
  document.getElementById('clearBtn').style.display = 'block';

  createTabs();
  switchTab(type);
}

function createTabs() {
  const tabsContainer = document.getElementById('resultTabs');
  tabsContainer.style.display = 'flex';
  tabsContainer.innerHTML = '';

  const types = Object.keys(state.results);

  types.forEach(type => {
    const tab = document.createElement('button');
    tab.className = 'tab';
    tab.textContent = formatTabName(type);
    tab.dataset.type = type;
    tab.addEventListener('click', () => switchTab(type));
    tabsContainer.appendChild(tab);
  });
}

function switchTab(type) {
  state.activeTab = type;

  // Update active tab
  document.querySelectorAll('.tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.type === type);
  });

  // Render content
  renderResultContent(type);
}

async function renderResultContent(type) {
  const container = document.getElementById('resultsContent');
  container.innerHTML = '';

  const results = state.results[type];

  if (!results) {
    container.innerHTML = '<p class="text-center">No results available</p>';
    return;
  }

  // Render based on type
  switch (type) {
    case 'A':
    case 'AAAA':
      renderIPRecords(container, results, type);
      break;
    case 'MX':
      await renderMXRecords(container, results);
      break;
    case 'NS':
      await renderNSRecords(container, results);
      break;
    case 'CNAME':
      renderCNAMERecords(container, results);
      break;
    case 'TXT':
      renderTXTRecords(container, results);
      break;
    case 'SOA':
      renderSOARecords(container, results);
      break;
    case 'PTR':
      renderPTRRecords(container, results);
      break;
    case 'WHOIS':
      renderWhoisInfo(container, results);
      break;
    case 'IP_WHOIS':
      renderIPWhoisInfo(container, results);
      break;
    default:
      renderGenericRecords(container, results, type);
  }
}

async function renderIPRecords(container, results, type) { /* REPLACED */ }`, answer.data);
        if (answer.TTL) {
          addResultItem(card, 'TTL', `${answer.TTL} seconds`);
        }
      });
    } else {
      addResultItem(card, 'Status', 'No records found');
    }

    addResultItem(card, 'Query Time', formatTime(result.timestamp));
    container.appendChild(card);
  });
}

async function renderMXRecords(container, results) {
  for (const result of Object.values(results)) {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      const sortedAnswers = result.data.Answer.sort((a, b) => {
        const priorityA = parseInt(a.data.split(' ')[0]) || 0;
        const priorityB = parseInt(b.data.split(' ')[0]) || 0;
        return priorityA - priorityB;
      });

      for (let index = 0; index < sortedAnswers.length; index++) {
        const answer = sortedAnswers[index];
        const parts = answer.data.split(' ');
        const priority = parts[0];
        const server = parts.slice(1).join(' ').replace(/\.$/, ''); // Remove trailing dot

        addResultItem(card, `Mail Server ${index + 1}`, server);
        addResultItem(card, 'Priority', priority);

        // Resolve IP address for the mail server
        try {
          const ipResponse = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(server)}&type=A`);
          if (ipResponse.ok) {
            const ipData = await ipResponse.json();
            if (ipData.Answer && ipData.Answer.length > 0) {
              const ips = ipData.Answer.map(a => a.data).join(', ');
              addResultItem(card, 'IP Address', ips);
            }
          }
        } catch (err) {
          console.error(`Failed to resolve IP for ${server}:`, err);
        }

        if (answer.TTL) {
          addResultItem(card, 'TTL', `${answer.TTL} seconds`);
        }

        if (index < sortedAnswers.length - 1) {
          const hr = document.createElement('hr');
          hr.style.margin = 'var(--space-md) 0';
          hr.style.border = 'none';
          hr.style.borderTop = '1px solid var(--border-color)';
          card.appendChild(hr);
        }
      }
    } else {
      addResultItem(card, 'Status', 'No MX records found');
    }

    container.appendChild(card);
  }
}

async function renderNSRecords(container, results) {
  for (const result of Object.values(results)) {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      for (let index = 0; index < result.data.Answer.length; index++) {
        const answer = result.data.Answer[index];
        const server = answer.data.replace(/\.$/, ''); // Remove trailing dot

        addResultItem(card, `Nameserver ${index + 1}`, server);

        // Resolve IP address for the nameserver
        try {
          const ipResponse = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(server)}&type=A`);
          if (ipResponse.ok) {
            const ipData = await ipResponse.json();
            if (ipData.Answer && ipData.Answer.length > 0) {
              const ips = ipData.Answer.map(a => a.data).join(', ');
              addResultItem(card, 'IP Address', ips);
            }
          }
        } catch (err) {
          console.error(`Failed to resolve IP for ${server}:`, err);
        }

        if (index < result.data.Answer.length - 1) {
          const hr = document.createElement('hr');
          hr.style.margin = 'var(--space-md) 0';
          hr.style.border = 'none';
          hr.style.borderTop = '1px solid var(--border-color)';
          card.appendChild(hr);
        }
      }
    } else {
      addResultItem(card, 'Status', 'No NS records found');
    }

    container.appendChild(card);
  }
}

function renderCNAMERecords(container, results) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      result.data.Answer.forEach((answer, index) => {
        addResultItem(card, 'Canonical Name', answer.data);
        if (answer.TTL) {
          addResultItem(card, 'TTL', `${answer.TTL} seconds`);
        }
      });
    } else {
      addResultItem(card, 'Status', 'No CNAME records found');
    }

    container.appendChild(card);
  });
}

function renderTXTRecords(container, results) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      result.data.Answer.forEach((answer, index) => {
        const txtValue = answer.data.replace(/^"|"$/g, '');
        addResultItem(card, `TXT Record ${index + 1}`, txtValue);

        // Detect common TXT record types
        if (txtValue.startsWith('v=spf')) {
          addResultItem(card, 'Type', 'SPF Record');
        } else if (txtValue.includes('v=DKIM')) {
          addResultItem(card, 'Type', 'DKIM Record');
        } else if (txtValue.startsWith('v=DMARC')) {
          addResultItem(card, 'Type', 'DMARC Record');
        }

        if (index < result.data.Answer.length - 1) {
          card.appendChild(document.createElement('hr'));
        }
      });
    } else {
      addResultItem(card, 'Status', 'No TXT records found');
    }

    container.appendChild(card);
  });
}

function renderSOARecords(container, results) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      const soa = result.data.Answer[0].data.split(' ');

      addResultItem(card, 'Primary NS', soa[0] || 'N/A');
      addResultItem(card, 'Admin Email', (soa[1] || 'N/A').replace('.', '@', 1));
      addResultItem(card, 'Serial', soa[2] || 'N/A');
      addResultItem(card, 'Refresh', `${soa[3] || 'N/A'} seconds`);
      addResultItem(card, 'Retry', `${soa[4] || 'N/A'} seconds`);
      addResultItem(card, 'Expire', `${soa[5] || 'N/A'} seconds`);
      addResultItem(card, 'Minimum TTL', `${soa[6] || 'N/A'} seconds`);
    } else {
      addResultItem(card, 'Status', 'No SOA records found');
    }

    container.appendChild(card);
  });
}

function renderPTRRecords(container, results) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      result.data.Answer.forEach((answer, index) => {
        addResultItem(card, 'Hostname', answer.data);
      });
    } else {
      addResultItem(card, 'Status', 'No PTR records found');
    }

    container.appendChild(card);
  });
}

function renderWhoisInfo(container, results) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider);

    if (result.data.note) {
      const note = document.createElement('p');
      note.style.color = 'var(--text-secondary)';
      note.style.marginBottom = 'var(--space-md)';
      note.textContent = result.data.note;
      card.appendChild(note);
    }

    // Display available WHOIS data
    const whoisData = result.data;

    if (whoisData.domain) addResultItem(card, 'Domain', whoisData.domain);
    if (whoisData.registrar && whoisData.registrar !== 'N/A') addResultItem(card, 'Registrar', whoisData.registrar);

    // Created date with age calculation
    if (whoisData.created && whoisData.created !== 'N/A') {
      const createdDate = new Date(whoisData.created);
      const now = new Date();
      const ageInDays = Math.floor((now - createdDate) / (1000 * 60 * 60 * 24));
      const ageInYears = Math.floor(ageInDays / 365);
      const remainingDays = ageInDays % 365;

      let ageText = '';
      if (ageInYears > 0) {
        ageText = `${ageInYears} year${ageInYears > 1 ? 's' : ''}`;
        if (remainingDays > 0) {
          ageText += `, ${remainingDays} day${remainingDays > 1 ? 's' : ''}`;
        }
      } else {
        ageText = `${ageInDays} day${ageInDays > 1 ? 's' : ''}`;
      }

      addResultItem(card, 'Created', createdDate.toLocaleString());
      addResultItem(card, 'Domain Age', ageText);
    }

    if (whoisData.updated && whoisData.updated !== 'N/A') {
      addResultItem(card, 'Updated', new Date(whoisData.updated).toLocaleString());
    }

    // Expiration date with days remaining and warning
    if (whoisData.expires && whoisData.expires !== 'N/A') {
      const expiresDate = new Date(whoisData.expires);
      const now = new Date();
      const daysUntilExpiry = Math.floor((expiresDate - now) / (1000 * 60 * 60 * 24));

      addResultItem(card, 'Expires', expiresDate.toLocaleString());

      // Create expiration warning item
      const expiryItem = document.createElement('div');
      expiryItem.className = 'result-item';

      const expiryLabel = document.createElement('div');
      expiryLabel.className = 'result-label';
      expiryLabel.textContent = 'Days Until Expiry';

      const expiryValue = document.createElement('div');
      expiryValue.className = 'result-value';

      let expiryText = '';
      let shouldHighlight = false;

      if (daysUntilExpiry < 0) {
        expiryText = `Expired ${Math.abs(daysUntilExpiry)} days ago`;
        shouldHighlight = true;
      } else if (daysUntilExpiry === 0) {
        expiryText = 'Expires today!';
        shouldHighlight = true;
      } else if (daysUntilExpiry <= 15) {
        expiryText = `${daysUntilExpiry} day${daysUntilExpiry > 1 ? 's' : ''} (⚠️ EXPIRING SOON!)`;
        shouldHighlight = true;
      } else if (daysUntilExpiry <= 30) {
        expiryText = `${daysUntilExpiry} days`;
        expiryValue.style.color = 'var(--accent-orange)';
      } else {
        const yearsUntilExpiry = Math.floor(daysUntilExpiry / 365);
        const remainingDays = daysUntilExpiry % 365;
        if (yearsUntilExpiry > 0) {
          expiryText = `${yearsUntilExpiry} year${yearsUntilExpiry > 1 ? 's' : ''}, ${remainingDays} day${remainingDays > 1 ? 's' : ''}`;
        } else {
          expiryText = `${daysUntilExpiry} days`;
        }
      }

      expiryValue.textContent = expiryText;

      // Highlight critical expirations
      if (shouldHighlight) {
        expiryValue.style.color = 'hsl(0, 85%, 60%)';
        expiryValue.style.fontWeight = '700';
        expiryItem.style.background = 'hsla(0, 85%, 60%, 0.1)';
        expiryItem.style.padding = 'var(--space-sm)';
        expiryItem.style.borderRadius = 'var(--radius-sm)';
        expiryItem.style.border = '1px solid hsla(0, 85%, 60%, 0.3)';
      }

      const copyBtn = document.createElement('button');
      copyBtn.className = 'copy-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => copyToClipboard(`${daysUntilExpiry} days`, copyBtn));

      expiryItem.appendChild(expiryLabel);
      expiryItem.appendChild(expiryValue);
      expiryItem.appendChild(copyBtn);
      card.appendChild(expiryItem);
    }

    if (whoisData.status && whoisData.status.length > 0) {
      addResultItem(card, 'Status', Array.isArray(whoisData.status) ? whoisData.status.join(', ') : whoisData.status);
    }
    if (whoisData.nameservers && whoisData.nameservers !== 'N/A') {
      addResultItem(card, 'Nameservers', whoisData.nameservers);
    }

    // If we have DNS records as fallback
    if (whoisData.records) {
      const info = document.createElement('p');
      info.style.marginTop = 'var(--space-md)';
      info.innerHTML = '<strong>Available DNS Information:</strong>';
      card.appendChild(info);

      Object.keys(whoisData.records).forEach(recordType => {
        addResultItem(card, recordType + ' Records', 'Available (see tabs above)');
      });
    }

    container.appendChild(card);
  });
}

function renderIPWhoisInfo(container, results) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider);
    const data = result.data;

    if (data.query) addResultItem(card, 'IP Address', data.query);
    if (data.country) addResultItem(card, 'Country', `${data.country} (${data.countryCode})`);
    if (data.region) addResultItem(card, 'Region', `${data.regionName} (${data.region})`);
    if (data.city) addResultItem(card, 'City', data.city);
    if (data.zip) addResultItem(card, 'Zip Code', data.zip);
    if (data.lat && data.lon) addResultItem(card, 'Coordinates', `${data.lat}, ${data.lon}`);
    if (data.timezone) addResultItem(card, 'Timezone', data.timezone);
    if (data.isp) addResultItem(card, 'ISP', data.isp);
    if (data.org) addResultItem(card, 'Organization', data.org);
    if (data.as) addResultItem(card, 'AS Number', data.as);

    container.appendChild(card);
  });
}

function renderGenericRecords(container, results, type) {
  Object.values(results).forEach(result => {
    const card = createResultCard(result.provider, result.location);

    if (result.data.Answer && result.data.Answer.length > 0) {
      result.data.Answer.forEach((answer, index) => {
        addResultItem(card, `Record ${index + 1}`, answer.data);
        if (answer.TTL) {
          addResultItem(card, 'TTL', `${answer.TTL} seconds`);
        }
      });
    } else {
      addResultItem(card, 'Status', `No ${type} records found`);
    }

    container.appendChild(card);
  });
}

// ============================================
// UI Helper Functions
// ============================================

function createResultCard(title, subtitle = '') {
  const card = document.createElement('div');
  card.className = 'result-card';

  const header = document.createElement('h4');
  header.textContent = title;
  if (subtitle) {
    const sub = document.createElement('span');
    sub.style.fontSize = 'var(--font-size-sm)';
    sub.style.color = 'var(--text-tertiary)';
    sub.style.fontWeight = 'normal';
    sub.textContent = ` • ${subtitle}`;
    header.appendChild(sub);
  }

  card.appendChild(header);
  return card;
}

function addResultItem(card, label, value) {
  const item = document.createElement('div');
  item.className = 'result-item';

  const labelEl = document.createElement('div');
  labelEl.className = 'result-label';
  labelEl.textContent = label;

  const valueEl = document.createElement('div');
  valueEl.className = 'result-value';
  valueEl.textContent = value;

  const copyBtn = document.createElement('button');
  copyBtn.className = 'copy-btn';
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('click', () => copyToClipboard(value, copyBtn));

  item.appendChild(labelEl);
  item.appendChild(valueEl);
  item.appendChild(copyBtn);

  card.appendChild(item);
}

function showError(message) {
  document.getElementById('loadingState').classList.add('hidden');
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('resultsContent').classList.add('active');

  const container = document.getElementById('resultsContent');
  container.innerHTML = `
    <div class="error-state">
      <h4>⚠️ Error</h4>
      <p>${message}</p>
    </div>
  `;
}

// ============================================
// Utility Functions
// ============================================

function isValidDomain(domain) {
  const domainRegex = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/i;
  return domainRegex.test(domain);
}

function isValidIP(ip) {
  // IPv4
  const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  // IPv6
  const ipv6Regex = /^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$/;

  return ipv4Regex.test(ip) || ipv6Regex.test(ip);
}

function formatTabName(type) {
  const names = {
    'A': 'A Records',
    'AAAA': 'IPv6',
    'MX': 'Mail',
    'NS': 'Nameservers',
    'CNAME': 'CNAME',
    'TXT': 'TXT',
    'SOA': 'SOA',
    'PTR': 'Reverse DNS',
    'WHOIS': 'WHOIS',
    'IP_WHOIS': 'IP Info'
  };

  return names[type] || type;
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleString();
}

async function copyToClipboard(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    const originalText = button.textContent;
    button.textContent = '✓ Copied';
    button.style.background = 'var(--accent-green)';
    button.style.color = 'white';

    setTimeout(() => {
      button.textContent = originalText;
      button.style.background = '';
      button.style.color = '';
    }, 2000);
  } catch (err) {
    console.error('Failed to copy:', err);
  }
}

// ============================================
// Export & History Functions
// ============================================

function exportResults() {
  const data = {
    domain: state.currentDomain,
    timestamp: new Date().toISOString(),
    results: state.results
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dns-lookup-${state.currentDomain}-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function clearResults() {
  state.results = {};
  state.activeTab = null;

  document.getElementById('resultsContent').classList.remove('active');
  document.getElementById('resultTabs').style.display = 'none';
  document.getElementById('emptyState').classList.remove('hidden');
  document.getElementById('exportBtn').style.display = 'none';
  document.getElementById('clearBtn').style.display = 'none';
}

function addToHistory(domain, type) {
  const entry = {
    domain,
    type,
    timestamp: new Date().toISOString()
  };

  // Remove duplicates
  state.history = state.history.filter(h =>
    !(h.domain === domain && h.type === type)
  );

  // Add to beginning
  state.history.unshift(entry);

  // Keep last 50
  state.history = state.history.slice(0, 50);
}

function saveHistory() {
  localStorage.setItem('searchHistory', JSON.stringify(state.history));
}

function loadHistory() {
  // History could be displayed in a sidebar or dropdown in future versions
  console.log('Search history loaded:', state.history.length, 'entries');
}
// Ping Results Renderer
function renderPingResults(container, results) {
    Object.values(results).forEach(result => {
        const card = createResultCard(result.provider);
        const data = result.data;

        addResultItem(card, 'Target', data.target);
        if (data.ip) addResultItem(card, 'IP Address', data.ip);

        // Individual ping results
        if (data.results && data.results.length > 0) {
            const resultsHeader = document.createElement('h4');
            resultsHeader.style.marginTop = 'var(--space-md)';
            resultsHeader.style.fontSize = 'var(--font-size-base)';
            resultsHeader.textContent = 'Ping Results:';
            card.appendChild(resultsHeader);

            data.results.forEach(ping => {
                const pingStatus = ping.success
                    ? `${ping.status} - ${ping.time}ms`
                    : ping.status;
                const valueColor = ping.success ? 'var(--accent-green)' : 'hsl(0, 70%, 50%)';

                const item = addResultItem(card, `Attempt ${ping.attempt}`, pingStatus);
                const valueEl = item.querySelector('.result-value');
                if (valueEl) valueEl.style.color = valueColor;
            });
        }

        // Statistics
        if (data.statistics) {
            const statsHeader = document.createElement('h4');
            statsHeader.style.marginTop = 'var(--space-lg)';
            statsHeader.style.fontSize = 'var(--font-size-base)';
            statsHeader.textContent = 'Statistics:';
            card.appendChild(statsHeader);

            addResultItem(card, 'Packets Sent', data.statistics.sent.toString());
            addResultItem(card, 'Packets Received', data.statistics.received.toString());
            addResultItem(card, 'Packets Lost', `${data.statistics.lost} (${data.statistics.packetLoss})`);

            if (data.statistics.received > 0) {
                addResultItem(card, 'Min Time', data.statistics.minTime);
                addResultItem(card, 'Max Time', data.statistics.maxTime);
                addResultItem(card, 'Avg Time', data.statistics.avgTime);
            }
        }

        const note = document.createElement('p');
        note.style.marginTop = 'var(--space-md)';
        note.style.fontSize = 'var(--font-size-xs)';
        note.style.color = 'var(--text-tertiary)';
        note.style.fontStyle = 'italic';
        note.textContent = 'Note: Browser-based ping uses HTTP requests, not ICMP. Times may differ from command-line ping.';
        card.appendChild(note);

        container.appendChild(card);
    });
}

// Traceroute Results Renderer
function renderTracerouteResults(container, results) {
    Object.values(results).forEach(result => {
        const card = createResultCard(result.provider);
        const data = result.data;

        if (data.target) addResultItem(card, 'Target', data.target);

        if (data.note) {
            const noteBox = document.createElement('div');
            noteBox.style.background = 'hsla(30, 95%, 60%, 0.1)';
            noteBox.style.border = '1px solid hsla(30, 95%, 60%, 0.3)';
            noteBox.style.borderRadius = 'var(--radius-md)';
            noteBox.style.padding = 'var(--space-md)';
            noteBox.style.marginBottom = 'var(--space-md)';

            const noteTitle = document.createElement('h4');
            noteTitle.style.color = 'var(--accent-orange)';
            noteTitle.style.marginBottom = 'var(--space-sm)';
            noteTitle.textContent = '⚠️ ' + data.note;
            noteBox.appendChild(noteTitle);

            const noteText = document.createElement('p');
            noteText.style.color = 'var(--text-secondary)';
            noteText.style.marginBottom = 'var(--space-sm)';
            noteText.textContent = data.message;
            noteBox.appendChild(noteText);

            card.appendChild(noteBox);
        }

        if (data.alternatives && data.alternatives.length > 0) {
            const altHeader = document.createElement('h4');
            altHeader.style.marginTop = 'var(--space-md)';
            altHeader.style.marginBottom = 'var(--space-sm)';
            altHeader.textContent = 'Alternatives:';
            card.appendChild(altHeader);

            const altList = document.createElement('ul');
            altList.style.marginLeft = 'var(--space-lg)';
            altList.style.color = 'var(--text-secondary)';

            data.alternatives.forEach(alt => {
                const li = document.createElement('li');
                li.style.marginBottom = 'var(--space-xs)';
                li.style.fontFamily = 'var(--font-mono)';
                li.style.fontSize = 'var(--font-size-sm)';
                li.textContent = alt;
                altList.appendChild(li);
            });

            card.appendChild(altList);
        }

        container.appendChild(card);
    });
}

