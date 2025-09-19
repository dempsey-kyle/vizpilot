// VizPilot - Client-side prompt → dataset → Plotly visualization

;(function () {
  const promptInput = document.getElementById('prompt')
  const btnGenerate = document.getElementById('btn-generate')
  const statusEl = document.getElementById('status')
  const presetsEl = document.getElementById('presets')
  const chartEl = document.getElementById('chart')
  const tableEl = document.getElementById('data-table')
  const btnExportCsv = document.getElementById('btn-export-csv')
  const btnExportImage = document.getElementById('btn-export-image')

  /**
   * State
   */
  let lastDataFrame = [] // Array of objects
  let lastFigure = null // Plotly figure reference

  /**
   * Preset prompts
   */
  const PRESETS = [
    'Compare monthly sales for 2024 by region as a stacked bar chart',
    'Show website traffic vs conversions over the last 12 weeks as a dual-axis line chart',
    'Pie chart of product category revenue share for Q1 2025',
    'Scatter plot of marketing spend vs revenue by channel with trendline',
    'Group bar of NPS by product tier for last 6 months',
  ]

  function renderPresets() {
    PRESETS.forEach((text) => {
      const btn = document.createElement('button')
      btn.className = 'preset'
      btn.textContent = text
      btn.addEventListener('click', () => {
        promptInput.value = text
        generateFromPrompt()
      })
      presetsEl.appendChild(btn)
    })
  }

  /**
   * Utilities
   */
  function setStatus(msg, kind = 'neutral') {
    statusEl.className = 'status' + (kind === 'ok' ? ' status--ok' : kind === 'warn' ? ' status--warn' : '')
    statusEl.textContent = msg
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min
  }

  function randomFrom(list) {
    return list[randInt(0, list.length - 1)]
  }

  function months(year = 2024) {
    return [
      `Jan ${year}`,
      `Feb ${year}`,
      `Mar ${year}`,
      `Apr ${year}`,
      `May ${year}`,
      `Jun ${year}`,
      `Jul ${year}`,
      `Aug ${year}`,
      `Sep ${year}`,
      `Oct ${year}`,
      `Nov ${year}`,
      `Dec ${year}`,
    ]
  }

  function slugify(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  }

  /**
   * Prompt parsing (very simple heuristic rules)
   */
  function parsePrompt(prompt) {
    const p = String(prompt || '').toLowerCase()
    const spec = {
      chartType: 'bar',
      xField: 'x',
      yField: 'y',
      seriesField: null,
      title: prompt || 'Generated Visualization',
      orientation: 'v',
      stacked: false,
      secondaryY: false,
      agg: 'sum',
    }

    if (/pie/.test(p)) spec.chartType = 'pie'
    else if (/scatter|trend/.test(p)) spec.chartType = 'scatter'
    else if (/line|timeseries|time series/.test(p)) spec.chartType = 'line'
    else if (/bar|column|stack/.test(p)) spec.chartType = 'bar'

    if (/stack/.test(p)) spec.stacked = true
    if (/horizontal|horizont/.test(p)) spec.orientation = 'h'
    if (/dual[- ]axis|secondary/.test(p)) spec.secondaryY = true

    if (/nps/.test(p)) {
      spec.yField = 'NPS'
    }

    return spec
  }

  /**
   * Synthetic data generation based on spec
   */
  function generateData(spec) {
    // Heuristics based on chart type and common biz entities
    const regions = ['North', 'South', 'East', 'West']
    const channels = ['Search', 'Social', 'Email', 'Affiliate', 'Direct']
    const categories = ['A', 'B', 'C', 'D']

    if (spec.chartType === 'pie') {
      const parts = categories.map((c) => ({ Category: `Category ${c}`, Value: randInt(8, 45) }))
      return parts
    }

    // Base time series 12 months
    const xs = months(/
      20\d\d/.test(spec.title) ? Number((spec.title.match(/20\d\d/) || [2024])[0]) : 2024
    )

    // Determine grouping
    const groupBy = /region/.test(spec.title.toLowerCase()) ? regions : /channel/.test(spec.title.toLowerCase()) ? channels : /category/.test(spec.title.toLowerCase()) ? categories.map((c) => `Category ${c}`) : null

    const rows = []
    if (groupBy) {
      for (const g of groupBy) {
        let base = randInt(40, 120)
        xs.forEach((m, i) => {
          const noise = randInt(-15, 15)
          const trend = Math.round(i * (Math.random() * 4))
          rows.push({ Period: m, Group: String(g), Value: Math.max(0, base + noise + trend) })
        })
      }
    } else {
      let base = randInt(60, 160)
      xs.forEach((m, i) => {
        const noise = randInt(-20, 20)
        const seasonality = [8, 6, 4, 2, 0, -2, -1, 1, 3, 5, 7, 9][i]
        rows.push({ Period: m, Value: Math.max(0, base + noise + seasonality + i * 2) })
      })
    }

    // Optional secondary series for dual axis request
    if (spec.secondaryY) {
      if (groupBy) {
        // Add conversion rate per group
        rows.forEach((r) => {
          r.ConvRate = Math.max(0.2, Math.min(0.9, (50 + randInt(-15, 15)) / 100))
        })
      } else {
        rows.forEach((r) => {
          r.ConvRate = Math.max(0.2, Math.min(0.9, (40 + randInt(-12, 12)) / 100))
        })
      }
    }

    return rows
  }

  /**
   * Render table
   */
  function renderTable(data) {
    if (!data || data.length === 0) {
      tableEl.innerHTML = ''
      return
    }
    const cols = Object.keys(data[0])
    const thead = `<thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead>`
    const tbody = `<tbody>${data
      .map((row) => `<tr>${cols.map((c) => `<td>${String(row[c])}</td>`).join('')}</tr>`)
      .join('')}</tbody>`
    tableEl.innerHTML = thead + tbody
  }

  /**
   * Plotly rendering
   */
  function renderChart(spec, data) {
    if (!data || data.length === 0) {
      Plotly.purge(chartEl)
      return
    }

    let traces = []
    let layout = {
      title: { text: spec.title, font: { size: 18 } },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: '#e6eaf2' },
      legend: { orientation: 'h', x: 0, y: 1.12 },
      margin: { t: 60, r: 30, b: 60, l: 60 },
      xaxis: { gridcolor: '#253255' },
      yaxis: { gridcolor: '#253255' },
    }

    if (spec.chartType === 'pie') {
      traces = [
        {
          type: 'pie',
          labels: data.map((d) => d.Category),
          values: data.map((d) => d.Value),
          textinfo: 'label+percent',
          hovertemplate: '%{label}: %{value}<extra></extra>',
        },
      ]
      layout.legend = { orientation: 'v' }
    } else {
      const hasGroup = 'Group' in data[0]
      const x = data.filter((v, idx, arr) => arr.findIndex((t) => t.Period === v.Period) === idx).map((d) => d.Period)

      if (hasGroup) {
        const groups = Array.from(new Set(data.map((d) => d.Group)))
        for (const g of groups) {
          const series = data.filter((d) => d.Group === g)
          const y = x.map((period) => (series.find((s) => s.Period === period) || {}).Value || 0)
          if (spec.chartType === 'line') {
            traces.push({ type: 'scatter', mode: 'lines+markers', name: g, x, y })
          } else if (spec.chartType === 'scatter') {
            traces.push({ type: 'scatter', mode: 'markers', name: g, x, y })
          } else {
            traces.push({ type: 'bar', name: g, x, y, orientation: spec.orientation })
          }
        }
        if (spec.stacked && spec.chartType === 'bar') {
          layout.barmode = 'stack'
        }
      } else {
        const y = data.map((d) => d.Value)
        if (spec.chartType === 'line') {
          traces.push({ type: 'scatter', mode: 'lines+markers', name: spec.yField, x: data.map((d) => d.Period), y })
        } else if (spec.chartType === 'scatter') {
          traces.push({ type: 'scatter', mode: 'markers', name: spec.yField, x: data.map((d) => d.Period), y })
        } else {
          traces.push({ type: 'bar', name: spec.yField, x: data.map((d) => d.Period), y, orientation: spec.orientation })
        }
      }

      if (spec.secondaryY && data[0].ConvRate != null) {
        const x2 = data.map((d) => d.Period)
        const y2 = data.map((d) => d.ConvRate)
        traces.push({
          type: 'scatter',
          mode: 'lines',
          name: 'Conversion Rate',
          x: x2,
          y: y2,
          yaxis: 'y2',
          line: { color: '#f1c40f' },
        })
        layout.yaxis2 = { overlaying: 'y', side: 'right', tickformat: ',.0%', color: '#f1c40f', gridcolor: '#253255' }
        layout.yaxis = { ...layout.yaxis, tickformat: ',.0f' }
      }
    }

    const config = { displayModeBar: true, responsive: true, toImageButtonOptions: { filename: slugify(spec.title) } }
    Plotly.react(chartEl, traces, layout, config)
    lastFigure = { traces, layout, config }
  }

  /**
   * CSV export
   */
  function downloadCsv(filename, data) {
    if (!data || data.length === 0) return
    const cols = Object.keys(data[0])
    const header = cols.join(',')
    const rows = data.map((r) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))
    const csv = [header, ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  /**
   * Main flow
   */
  async function generateFromPrompt() {
    const prompt = promptInput.value.trim()
    if (!prompt) {
      setStatus('Enter a prompt to generate a chart', 'warn')
      return
    }
    btnGenerate.disabled = true
    setStatus('Generating...')
    try {
      const spec = parsePrompt(prompt)
      const data = generateData(spec)
      lastDataFrame = data
      renderTable(data)
      renderChart(spec, data)
      setStatus('Done ✅', 'ok')
    } catch (err) {
      console.error(err)
      setStatus('Failed to generate. See console for details.', 'warn')
    } finally {
      btnGenerate.disabled = false
    }
  }

  /**
   * Init
   */
  function init() {
    renderPresets()
    btnGenerate.addEventListener('click', generateFromPrompt)
    promptInput.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'enter') generateFromPrompt()
    })
    btnExportCsv.addEventListener('click', () => downloadCsv(slugify((lastFigure?.layout?.title?.text) || 'vizpilot_data') + '.csv', lastDataFrame))
    btnExportImage.addEventListener('click', () => {
      Plotly.downloadImage(chartEl, { format: 'png', filename: slugify((lastFigure?.layout?.title?.text) || 'vizpilot_chart') })
    })

    // Seed with first preset
    promptInput.value = PRESETS[0]
    generateFromPrompt()
  }

  init()
})()


