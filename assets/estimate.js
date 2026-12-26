// 概算の基準額（税別・円）。null の条件では金額を提示しない。
const rates = {
  operator: 30000,
  setup: 20000,
  stageStaff: 20000,
  equipment: {
    speech: 20000, community: 45000, dance: 40000, karaoke: 40000,
    acoustic: 35000, band: 60000, festival: null, other: null
  },
  audience: { 50: 0, 100: 5000, 300: 15000, 500: 30000, 1000: null, more: null },
  outdoor: 15000,
  additionalDay: 0.7,
  equipmentBudgetFactor: 1.25
};

export function calculateEstimate({ plan, eventType, audience, days, setup, staff = '0', venue, admission }) {
  const consult = reason => ({ amount: null, reason });
  if (admission === 'paid') return consult('有料公演は、演目や会場の条件を伺って個別にお見積もりします。');
  if (eventType === 'festival') return consult('音楽フェスは出演者数や転換の回数に応じて、機材とスタッフの人数を確認します。');
  if (eventType === 'other') return consult('演目や進行に合わせてお見積もりします。予定している内容をお知らせください。');
  if (days === '4') return consult('4日以上のご依頼は、日程と機材の設置期間を伺ってお見積もりします。');
  if (rates.audience[audience] == null || (audience === '500' && (venue === 'outdoor' || eventType === 'band'))) {
    return consult('この規模の催事は、会場の広さやスタッフの人数を確認してお見積もりします。');
  }
  if (admission !== 'free' || !['1', '2', '3'].includes(days) ||
      !['0', '1', '2', '3'].includes(staff) ||
      !['no', 'yes'].includes(setup) || !['indoor', 'outdoor'].includes(venue) ||
      !['equipment', 'operator'].includes(plan) || rates.equipment[eventType] == null) {
    return consult('ご希望の条件を伺ってお見積もりします。');
  }

  const duration = Number(days);
  // 人件費は実額。スタッフは本番・リハーサルの各日、前日夜の仕込みは1回分。
  const labor = duration * (rates.operator + Number(staff) * rates.stageStaff)
    + (setup === 'yes' ? rates.setup : 0);
  const gear = plan === 'equipment'
    ? rates.equipment[eventType] + rates.audience[audience] + (venue === 'outdoor' ? rates.outdoor : 0)
    : 0;
  // 連日割引・予算の余裕・千円単位の切り上げは機材費だけに適用。
  const gearBudget = gear * (1 + rates.additionalDay * (duration - 1)) * rates.equipmentBudgetFactor;
  const laborWithTax = labor * 110 / 100;
  const gearWithTax = Math.ceil((gearBudget * 110 / 100) / 1000) * 1000;
  const reason = plan === 'equipment'
    ? '機材費には余裕を持たせています。会場や機材構成によっては、概算を超える場合があります。'
    : '会場の機材を使用する場合の人件費です。作業内容を伺ったうえで、正式にお見積もりします。';
  return { amount: laborWithTax + gearWithTax, reason };
}

function setupEstimator() {
  const byId = id => document.getElementById(id);
  const form = byId('estimate-form');
  const mail = byId('estimate-mail');
  const address = mail.getAttribute('href');
  const textBox = byId('estimate-text');
  const copyState = byId('copy-state');
  const number = new Intl.NumberFormat('ja-JP');

  function update() {
    const values = Object.fromEntries(new FormData(form));
    const { amount, reason } = calculateEstimate(values);
    const hasAmount = amount !== null;
    const label = name => {
      const field = form.elements.namedItem(name);
      return field.selectedOptions
        ? field.selectedOptions[0].textContent
        : form.querySelector('input[name="' + name + '"]:checked').nextElementSibling.textContent;
    };
    const plan = 'オペレーター1名（' + label('plan') + '）';
    const staff = values.staff === '0'
      ? 'ステージスタッフなし'
      : 'ステージスタッフ ' + label('staff') + ' × ' + label('days');
    const schedule = '拘束' + label('days') + ' ／ 前日夜の仕込み' + label('setup');
    const event = label('eventType') + '（' + label('venue') + '）';
    const attendance = '入場' + label('admission') + ' ／ 来場者数 ' + label('audience') + '／日';
    const result = hasAmount ? number.format(amount) + '円（税込）' : '個別相談';
    const scope = [
      !hasAmount ? '' : values.plan === 'equipment' ? '機材の設営・調整・撤収を含みます。' : '機材の持ち込みは含みません。',
      values.eventType === 'karaoke' ? 'カラオケ機器の手配は別途です。' : '',
      values.plan === 'equipment' && ['2', '3'].includes(values.days) && hasAmount ? '同じ会場で機材を据え置く想定です。' : '',
      values.setup === 'yes' && hasAmount ? '前日夜の仕込みはオペレーター1名で行う想定です。' : '',
      hasAmount ? '交通・宿泊費は別途ご相談ください。' : '会場図や進行表がお手元にあれば、メールに添付していただけます。'
    ].join('');

    byId('estimate-label').textContent = hasAmount ? 'ご予算の目安' : 'お見積もりについて';
    byId('estimate-amount').textContent = hasAmount ? number.format(amount) : result;
    byId('estimate-unit').hidden = !hasAmount;
    byId('estimate-note').textContent = reason;
    byId('estimate-plan').textContent = plan;
    byId('estimate-setup').textContent = schedule;
    byId('estimate-staff').textContent = staff;
    byId('staff-rate').hidden = !hasAmount;
    byId('staff-rate').textContent = hasAmount ? '1名1日 税別' + number.format(rates.stageStaff) + '円' : '';
    byId('estimate-event').innerText = event + '\n' + attendance;
    byId('estimate-scope').textContent = scope;
    byId('estimate-copy').textContent = hasAmount ? '見積もり内容をコピー' : '相談内容をコピー';
    mail.textContent = hasAmount ? 'この内容で問い合わせる' : 'この内容で相談する';

    const subject = '音響のご相談（' + label('eventType') + '）';
    const body = [
      '日下部電気音響 御中', '', '下記の内容で音響のお見積もりをお願いします。', '',
      '【開催日】', '【会場名・所在地】', '【お名前・団体名】', '',
      '【希望条件】', plan, schedule, staff, event, attendance, '',
      '【シミュレーターの結果】', hasAmount ? '概算 ' + result : result, '',
      '【その他のご希望】', ''
    ].join('\r\n');
    mail.href = address + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    textBox.value = body;
    textBox.hidden = true;
    copyState.textContent = '';
  }

  form.addEventListener('change', update);
  form.addEventListener('reset', () => requestAnimationFrame(update));
  form.addEventListener('submit', event => event.preventDefault());
  window.addEventListener('pageshow', update);
  byId('estimate-copy').addEventListener('click', async () => {
    const body = textBox.value;
    try {
      await navigator.clipboard.writeText(body);
      if (body === textBox.value) copyState.textContent = 'コピーしました';
    } catch {
      if (body !== textBox.value) return;
      textBox.hidden = false;
      textBox.focus();
      textBox.select();
      copyState.textContent = '下の文章を選択してコピーしてください。';
    }
  });

  update();
  byId('estimate-fallback').hidden = true;
  byId('estimate-layout').hidden = false;
}

if (typeof document !== 'undefined') setupEstimator();
