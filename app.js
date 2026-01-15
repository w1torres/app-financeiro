/* app.js */
/*
  Protótipo Gestor de Contas
  - localStorage key: gc-proto-v1
  - funcionalidades: adicionar, editar (via reuso do formulário), marcar pago, remover, filtros por mês/status, saldo inicial, export CSV
*/

const STORAGE_KEY = 'gc-proto-v1'

/* --- helpers --- */
const $ = sel => document.querySelector(sel)
const $$ = sel => document.querySelectorAll(sel)
const fmt = v => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function monthKeyFromDate(dateStr){
  const d = new Date(dateStr)
  if (isNaN(d)) return ''
  // Adiciona a correção de fuso horário para evitar problemas com datas
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2,'0')
  return `${y}-${m}`
}

/* --- state --- */
let state = {
  items: [], // { id, title, category, amount, dueDate (YYYY-MM-DD), paid:boolean, paidDate:YYYY-MM-DD|null }
  initialBalance: 0,
  filterMonth: '', // YYYY-MM
  filterStatus: 'all',
  editingId: null
}

/* --- persistence --- */
function load(){
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw){
    try{
      const parsed = JSON.parse(raw)
      state = { ...state, ...parsed }
    } catch(e){ console.error('load error', e) }
  }
  // default filter month = current month if empty
  if (!state.filterMonth){
    const now = new Date()
    state.filterMonth = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`
  }
}

function save(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    items: state.items,
    initialBalance: state.initialBalance,
    filterMonth: state.filterMonth,
    filterStatus: state.filterStatus
  }))
}

/* --- render --- */
function render(){
  // filters UI
  $('#filter-month').value = state.filterMonth
  $('#filter-status').value = state.filterStatus
  $('#initial-balance').value = state.initialBalance || ''

  // filtered items for the selected month
  const rows = state.items.filter(it => {
    if (!it.dueDate) return false
    if (monthKeyFromDate(it.dueDate) !== state.filterMonth) return false
    if (state.filterStatus === 'paid' && !it.paid) return false
    if (state.filterStatus === 'unpaid' && it.paid) return false
    return true
  })

  // totals
  const total = rows.reduce((s,i)=>s + Number(i.amount || 0), 0)
  const paid = rows.filter(i=>i.paid).reduce((s,i)=>s + Number(i.amount || 0),0)
  const unpaid = total - paid
  const remaining = Number(state.initialBalance || 0) - total

  $('#total-month').textContent = 'R$ ' + fmt(total)
  $('#total-paid').textContent = 'R$ ' + fmt(paid)
  $('#total-unpaid').textContent = 'R$ ' + fmt(unpaid)
  $('#show-initial').textContent = 'R$ ' + fmt(state.initialBalance)
  $('#balance-remaining').textContent = 'R$ ' + fmt(remaining)
  $('#count-items').textContent = `${rows.length} item(s)`

  // table
  const tbody = $('#table-items tbody')
  tbody.innerHTML = ''
  rows.sort((a,b)=> new Date(a.dueDate) - new Date(b.dueDate))
  rows.forEach(it=>{
    const tr = document.createElement('tr')
    tr.innerHTML = `
      <td>
        <div style="font-weight:600">${escapeHtml(it.title)}</div>
        <div class="tiny" style="margin-top:4px">${it.note ? escapeHtml(it.note) + ' • ' : ''}ID: ${it.id}</div>
      </td>
      <td><div class="pill">${escapeHtml(it.category || '—')}</div></td>
      <td>${it.dueDate}</td>
      <td>R$ ${fmt(it.amount)}</td>
      <td>${it.paid ? '<span class="tiny success-text">Pago</span>' : '<span class="tiny danger-text">Não pago</span>'}</td>
      <td class="text-right">
        ${it.paid ? `<button class="btn btn-ghost" data-action="undo" data-id="${it.id}">Reabrir</button>` :
                   `<button class="btn btn-success" data-action="pay" data-id="${it.id}">Marcar pago</button>`}
        <button class="btn btn-ghost" data-action="edit" data-id="${it.id}">Editar</button>
        <button class="btn btn-danger" data-action="del" data-id="${it.id}">Remover</button>
      </td>
    `
    tbody.appendChild(tr)
  })

  // attach actions
  tbody.querySelectorAll('button').forEach(btn=>{
    btn.addEventListener('click', onTableAction)
  })
}

/* --- events --- */
function onTableAction(e){
  const btn = e.currentTarget
  const action = btn.getAttribute('data-action')
  const id = btn.getAttribute('data-id')
  if (action === 'pay') markPaid(id)
  if (action === 'undo') markUnpaid(id)
  if (action === 'del') removeItem(id)
  if (action === 'edit') loadIntoForm(id)
}

function addItemFromForm(){
  const title = $('#input-title').value.trim()
  const category = $('#input-category').value.trim()
  const amount = parseFloat($('#input-amount').value)
  const dueDate = $('#input-due').value
  const paid = $('#input-paid').value === 'yes'

  if (!title || !dueDate || isNaN(amount)) {
    alert('Preencha título, data de vencimento e valor válidos.')
    return
  }

  if (state.editingId){
    // edit mode
    state.items = state.items.map(it => it.id === state.editingId ? { ...it, title, category, amount, dueDate, paid, paidDate: paid ? (it.paidDate || todayIso()) : null } : it)
    state.editingId = null
    $('#btn-add').textContent = 'Adicionar conta'
  } else {
    const newItem = {
      id: uid(),
      title,
      category,
      amount,
      dueDate,
      paid,
      paidDate: paid ? todayIso() : null,
      note: ''
    }
    state.items.push(newItem)
  }

  // reset form
  $('#form-add').reset()
  save()
  render()
}

function loadIntoForm(id){
  const it = state.items.find(x=>x.id===id)
  if (!it) return
  $('#input-title').value = it.title
  $('#input-category').value = it.category
  $('#input-amount').value = it.amount
  $('#input-due').value = it.dueDate
  $('#input-paid').value = it.paid ? 'yes' : 'no'
  state.editingId = id
  $('#btn-add').textContent = 'Salvar alteração'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function markPaid(id){
  state.items = state.items.map(it => it.id === id ? ({ ...it, paid: true, paidDate: todayIso() }) : it)
  save(); render()
}
function markUnpaid(id){
  state.items = state.items.map(it => it.id === id ? ({ ...it, paid: false, paidDate: null }) : it)
  save(); render()
}
function removeItem(id){
  if (!confirm('Remover este lançamento?')) return
  state.items = state.items.filter(it => it.id !== id)
  save(); render()
}

/* --- UI hooks --- */
$('#btn-add').addEventListener('click', (ev)=>{
  ev.preventDefault()
  addItemFromForm()
})

$('#filter-month').addEventListener('change', e=>{
  state.filterMonth = e.target.value
  save(); render()
})
$('#filter-status').addEventListener('change', e=>{
  state.filterStatus = e.target.value
  save(); render()
})
$('#initial-balance').addEventListener('input', e=>{
  const v = parseFloat(e.target.value)
  state.initialBalance = isNaN(v) ? 0 : v
  save(); render()
})

$('#btn-clear').addEventListener('click', ()=>{
  if (!confirm('Apagar TODOS os dados locais deste protótipo?')) return
  localStorage.removeItem(STORAGE_KEY)
  state = { items: [], initialBalance:0, filterMonth: state.filterMonth, filterStatus:'all', editingId:null }
  render() // renderiza o estado zerado
  localStorage.removeItem(STORAGE_KEY) // Garante que o estado limpo não seja salvo
})

$('#btn-export').addEventListener('click', exportCSV)
$('#btn-sample').addEventListener('click', loadSampleData)

/* --- utilities --- */
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,6) }
function todayIso(){ return new Date().toISOString().slice(0,10) }
function escapeHtml(s){
  if (!s) return ''
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
}

/* --- CSV export --- */
function exportCSV(){
  const rows = [['id','title','category','amount','dueDate','paid','paidDate']]
  state.items.forEach(i=>{
    rows.push([i.id, i.title, i.category, String(i.amount), i.dueDate, i.paid ? '1' : '0', i.paidDate || ''])
  })
  const csv = rows.map(r => r.map(cell => `"${String(cell).replace(/"/g,'""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `gestor_contas_export_${new Date().toISOString().slice(0,10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/* --- sample data --- */
function loadSampleData(){
  if (!confirm('Inserir dados de exemplo (substitui os dados atuais)?')) return
  const now = new Date()
  const y = now.getFullYear(); const m = String(now.getMonth()+1).padStart(2,'0')
  const month = `${y}-${m}`
  state.items = [
    { id: uid(), title:'Conta de Água - CASAN', category:'Água', amount: 125.47, dueDate: `${month}-05`, paid:false, paidDate:null, note:'' },
    { id: uid(), title:'Conta de Luz - ENERGISA', category:'Luz', amount: 238.10, dueDate: `${month}-10`, paid:true, paidDate: `${month}-09`, note:'' },
    { id: uid(), title:'Internet - Vivo Fibra', category:'Internet', amount: 129.90, dueDate: `${month}-12`, paid:false, paidDate:null, note:'' },
    { id: uid(), title:'Fatura Cartão - Visa', category:'Cartão', amount: 985.20, dueDate: `${month}-18`, paid:false, paidDate:null, note:'Parcela 1/3' },
    { id: uid(), title:'Empréstimo - Banco X', category:'Empréstimo', amount: 420.00, dueDate: `${month}-25`, paid:true, paidDate: `${month}-24`, note:'Parcela mensal' }
  ]
  state.initialBalance = 3000
  state.filterMonth = month
  save(); render()
}

/* --- init --- */
load(); render()