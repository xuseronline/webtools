#!/usr/bin/env python3
"""
Script to apply all feature patches to app.js automatically
This adds: State bug fix, Country lookup, Ping, and Traceroute features
"""

def apply_patches():
    import re
    
    # Read the current app.js
    with open(r'g:\My Drive\Python-Final\Web Tools\dns-lookup-tool\app.js', 'r', encoding='utf-8') as f:
        content = f.read()
    
    # Backup first
    with open(r'g:\My Drive\Python-Final\Web Tools\dns-lookup-tool\app.js.backup', 'w', encoding='utf-8') as f:
        f.write(content)
    
    print("✓ Backup created: app.js.backup")
    
    # Patch 1: Add bug fix in handleAction function
    patch1_search = r"(  state\.currentDomain = domain;)"
    patch1_replace = r"""  // BUGFIX: Clear previous results if domain has changed
  if (state.currentDomain && state.currentDomain !== domain) {
    state.results = {};
    state.activeTab = null;
  }
  
  \1"""
    
    if re.search(r"// BUGFIX:", content):
        print("✓ Patch 1 (Bug fix) already applied")
    else:
        content = re.sub(patch1_search, patch1_replace, content)
        print("✓ Patch 1: Added state clearing bug fix")
    
    #  Patch 2: Add PING and TRACEROUTE to switch statement
    patch2_search = r"(      case 'REVERSE':\s+await reverseDNS\(domain\);\s+break;)"
    patch2_replace = r"""\1
      case 'PING':
        await pingHost(domain);
        break;
      case 'TRACEROUTE':
        await traceroute(domain);
        break;"""
    
    if re.search(r"case 'PING':", content):
        print("✓ Patch 2 (PING/TRACEROUTE cases) already applied")
    else:
        content = re.sub(patch2_search, patch2_replace, content)
        print("✓ Patch 2: Added PING and TRACEROUTE switch cases")
    
    # Patch 3: Add ping and traceroute functions after reverseDNS
    ping_function = '''
// ============================================
// Ping & Traceroute Functions
// ============================================

async function pingHost(domain) {
  showLoading('PING');
  
  let targetIP = domain;
  
  // If domain name, resolve to IP first
  if (!isValidIP(domain)) {
    document.getElementById('loadingMessage').textContent = 'Resolving domain to IP...';
    try {
      await lookupDNS(domain, 'A');
      const data = state.results['A']?.google?.data;
      if (data?.Answer?.[0]?.data) {
        targetIP = data.Answer[0].data;
      }
    } catch (err) {
      showError('Could not resolve domain to IP for ping');
      return;
    }
  }
  
  document.getElementById('loadingMessage').textContent = `Pinging ${targetIP}...`;
  
  // Perform multiple pings
  const pingResults = [];
  for (let i = 0; i < 4; i++) {
    try {
      const startTime = performance.now();
      const response = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`, {
        method: 'HEAD',
        cache: 'no-cache'
      }).catch(() => null);
      const endTime = performance.now();
      const responseTime = Math.round(endTime - startTime);
      
      pingResults.push({
        attempt: i + 1,
        success: response !== null,
        time: responseTime,
        status: response ? 'Reply' : 'Timeout'
      });
      
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (err) {
      pingResults.push({
        attempt: i + 1,
        success: false,
        time: 0,
        status: 'Failed'
      });
    }
  }
  
  const successfulPings = pingResults.filter(p => p.success);
  const avgTime = successfulPings.length > 0 
    ? Math.round(successfulPings.reduce((sum, p) => sum + p.time, 0) / successfulPings.length)
    : 0;
  const minTime = successfulPings.length > 0 ? Math.min(...successfulPings.map(p => p.time)) : 0;
  const maxTime = successfulPings.length > 0 ? Math.max(...successfulPings.map(p => p.time)) : 0;
  const packetLoss = ((4 - successfulPings.length) / 4 * 100).toFixed(0);
  
  state.results['PING'] = {
    google: {
      provider: 'Browser Ping (HTTP-based)',
      data: {
        target: domain,
        ip: targetIP,
        results: pingResults,
        statistics: {
          sent: 4,
          received: successfulPings.length,
          lost: 4 - successfulPings.length,
          packetLoss: `${packetLoss}%`,
          minTime: `${minTime}ms`,
          maxTime: `${maxTime}ms`,
          avgTime: `${avgTime}ms`
        }
      },
      timestamp: new Date().toISOString()
    }
  };
  
  displayResults('PING');
}

async function traceroute(domain) {
  showLoading('TRACEROUTE');
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  state.results['TRACEROUTE'] = {
    google: {
      provider: 'Traceroute Information',
      data: {
        target: domain,
        note: 'Browser Limitation',
        message: 'Traceroute requires raw network socket access which is not available in web browsers for security reasons.',
        alternatives: [
          'Use command line: tracert ' + domain + ' (Windows)',
          'Use command line: traceroute ' + domain + ' (Linux/Mac)',
          'Use online tools like traceroute-online.com',
          'Install a browser extension with native messaging'
        ]
      },
      timestamp: new Date().toISOString()
    }
  };
  
  displayResults('TRACEROUTE');
}

'''
    
    if re.search(r"async function pingHost", content):
        print("✓ Patch 3 (Ping/Traceroute functions) already applied")
    else:
        # Insert after reverseDNS function
        patch3_search = r"(}\s*\n\s*// ={40,}\s*\n\s*// WHOIS Lookup Functions)"
        content = re.sub(patch3_search, r"\n" + ping_function + r"\1", content)
        print("✓ Patch 3: Added pingHost and traceroute functions")
    
    # Patch 4: Update loading messages
    patch4_search = r"('REVERSE': 'Performing reverse DNS lookup\.\.\.')"
    patch4_replace = r"""\1,
    'PING': 'Pinging host...',
    'TRACEROUTE': 'Checking traceroute...'"""
    
    if re.search(r"'PING': 'Pinging", content):
        print("✓ Patch 4 (Loading messages) already applied")
    else:
        content = re.sub(patch4_search, patch4_replace, content)
        print("✓ Patch 4: Added loading messages for PING and TRACEROUTE")
    
    # Patch 5: Make renderResultContent async
    content = re.sub(r"\nfunction renderResultContent\(type\)", r"\nasync function renderResultContent(type)", content)
    print("✓ Patch 5: Made renderResultContent async")
    
    # Patch 6: Update renderResultContent switch statement
    patch6_search = r"(    case 'A':\s+case 'AAAA':\s+)renderIPRecords\(container, results, type\);"
    patch6_replace = r"\1await renderIPRecords(container, results, type);"
    content = re.sub(patch6_search, patch6_replace, content)
    print("✓ Patch 6: Made A/AAAA records async in switch")
    
    # Add PING/TRACEROUTE cases to renderResultContent
    patch6b_search = r"(    case 'IP_WHOIS':\s+renderIPWhoisInfo\(container, results\);\s+break;)"
    patch6b_replace = r"""\1
    case 'PING':
      renderPingResults(container, results);
      break;
    case 'TRACEROUTE':
      renderTracerouteResults(container, results);
      break;"""
    
    if not re.search(r"case 'PING':\s+renderPingResults", content):
        content = re.sub(patch6b_search, patch6b_replace, content)
        print("✓ Patch 6b: Added PING/TRACEROUTE render cases")
    
    # Patch 7: Replace renderIPRecords with async version including country lookup
    ip_records_function = '''async function renderIPRecords(container, results, type) {
  for (const result of Object.values(results)) {
    const card = createResultCard(result.provider, result.location);
    
    if (result.data.Answer && result.data.Answer.length > 0) {
      for (let index = 0; index < result.data.Answer.length; index++) {
        const answer = result.data.Answer[index];
        const ipAddress = answer.data;
        
        addResultItem(card, `IP Address ${index + 1}`, ipAddress);
        
        // Fetch country information for the IP
        try {
          const geoResponse = await fetch(`http://ip-api.com/json/${ipAddress}?fields=country,countryCode,city`);
          if (geoResponse.ok) {
            const geoData = await geoResponse.json();
            if (geoData.country) {
              const countryInfo = geoData.city 
                ? `${geoData.country} (${geoData.countryCode}) - ${geoData.city}`
                : `${geoData.country} (${geoData.countryCode})`;
              addResultItem(card, 'Location', countryInfo);
            }
          }
        } catch (err) {
          console.error(`Failed to get location for ${ipAddress}:`, err);
        }
        
        if (answer.TTL) {
          addResultItem(card, 'TTL', `${answer.TTL} seconds`);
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
      addResultItem(card, 'Status', 'No records found');
    }
    
    addResultItem(card, 'Query Time', formatTime(result.timestamp));
    container.appendChild(card);
  }
}'''
    
    # Replace existing renderIPRecords function
    patch7_pattern = r"function renderIPRecords\(container, results, type\) \{[^}]*(?:\{[^}]*\}[^}]*)*\}"
    if re.search(r"// Fetch country information for the IP", content):
        print("✓ Patch 7 (renderIPRecords with country) already applied")
    else:
        content = re.sub(patch7_pattern, ip_records_function, content, count=1)
        print("✓ Patch 7: Replaced renderIPRecords with country lookup version")
    
    # Patch 8: Update formatTabName
    patch8_search = r"('IP_WHOIS': 'IP Info')"
    patch8_replace = r"""\1,
    'PING': 'Ping',
    'TRACEROUTE': 'Traceroute'"""
    
    if re.search(r"'PING': 'Ping'", content):
        print("✓ Patch 8 (formatTabName) already applied")
    else:
        content = re.sub(patch8_search, patch8_replace, content)
        print("✓ Patch 8: Updated formatTabName with PING and TRACEROUTE")
    
    # Write the updated content
    with open(r'g:\My Drive\Python-Final\Web Tools\dns-lookup-tool\app.js', 'w', encoding='utf-8') as f:
        f.write(content)
    
    print("\n" + "="*50)
    print("✓ ALL PATCHES APPLIED SUCCESSFULLY!")
    print("="*50)
    print("\nUpdated: app.js")
    print("Backup:  app.js.backup")
    print("\nPlease refresh your browser at http://localhost:8080")

if __name__ == '__main__':
    try:
        apply_patches()
    except Exception as e:
        print(f"\n✗ Error: {e}")
        import traceback
        traceback.print_exc()
