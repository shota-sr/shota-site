// 1日・1ステージを基準とする税別の概算。人件費には割増・連日割引を適用しない。
const rates = {
  operator: 30000,
  setup: 20000,
  stageStaff: 20000,
  equipment: {
    speech: 20000, community: 45000, dance: 40000, karaoke: 40000,
    acoustic: 35000, band: 60000, festival: 100000, other: 80000
  },
  audience: { 50: 0, 100: 5000, 300: 15000, 500: 30000, 1000: 70000 },
  perExtra500: 50000,
  outdoor: 15000,
  additionalDayPercent: 70
};

function readCount(value, min) {
  const digits = String(value).trim().normalize('NFKC');
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(digits)) return null;
  const count = Number(digits.replace(/,/g, ''));
  return Number.isSafeInteger(count) && count >= min ? count : null;
}

function scheduleDetails({ days, dayCount = '4', audience, audienceCount = '1500' }) {
  return {
    duration: days === '4' ? readCount(dayCount, 4) : Number(days),
    people: audience === 'more' ? readCount(audienceCount, 1001) : Number(audience)
  };
}

// 設営・転換に必要な人数を見込み、利用者が選択した人数と重複して加算しない。
function crewMinimum(eventType, venue, people) {
  const complex = venue === 'outdoor' || eventType === 'band' || eventType === 'festival';
  if (people > 1500 || (people > 1000 && complex)) return 3;
  if (eventType === 'festival' || people > 1000 || (people > 500 && complex)) return 2;
  if (eventType === 'other' || people > 500 || (people > 300 && complex)) return 1;
  return 0;
}

export function calculateEstimate(values) {
  const { plan, eventType, audience, days, setup, staff = '0', venue, admission, installation = 'stay' } = values;
  const consult = reason => ({ amount: null, reason, minimumStaff: 0, staffCount: Number(staff) });
  if (admission === 'paid') return consult('有料公演は、演目や会場の条件を伺って個別にお見積もりします。');
  if (admission !== 'free' || !['1', '2', '3', '4'].includes(days) ||
      !['0', '1', '2', '3'].includes(staff) || !['stay', 'daily'].includes(installation) ||
      !['no', 'yes'].includes(setup) || !['indoor', 'outdoor'].includes(venue) ||
      !['equipment', 'operator'].includes(plan) || !Object.hasOwn(rates.equipment, eventType) ||
      (audience !== 'more' && !Object.hasOwn(rates.audience, audience))) {
    return consult('ご希望の条件を伺ってお見積もりします。');
  }

  const { duration, people } = scheduleDetails(values);
  if (!duration || !people) return consult('想定人数と拘束日数をご確認ください。');
  if (duration > 365) return consult('1年を超える長期のご依頼は、日程と稼働日を伺ってお見積もりします。');
  const bringingGear = plan === 'equipment';
  if (bringingGear && people > 10000) return consult('1万人を超える場合は、会場の広さやステージ配置を伺って機材と人員をお見積もりします。');

  const minimumStaff = bringingGear ? crewMinimum(eventType, venue, people) : 0;
  const staffCount = Math.max(Number(staff), minimumStaff);
  const labor = duration * (rates.operator + staffCount * rates.stageStaff)
    + (setup === 'yes' ? rates.setup : 0);

  // 1,000人超は500人単位で追加。日数・人数ともに「以上」の下限で固定しない。
  const audienceFee = people > 1000
    ? rates.audience[1000] + Math.ceil((people - 1000) / 500) * rates.perExtra500
    : rates.audience[people];
  const gear = bringingGear
    ? rates.equipment[eventType] + audienceFee + (venue === 'outdoor' ? rates.outdoor : 0)
    : 0;
  const additionalDay = installation === 'stay' ? rates.additionalDayPercent : 100;
  const gearTotal = gear * (100 + additionalDay * (duration - 1)) / 100;
  const laborWithTax = labor * 110 / 100;
  const gearWithTax = Math.ceil((gearTotal * 110 / 100) / 1000) * 1000;

  let reason = '表示金額は標準的な機材構成での概算料金です。会場条件や演目内容により変動する場合がございます。';
  if (!bringingGear) {
    reason = '会場の機材を使用する場合の人件費です。作業内容を伺ったうえで、正式にお見積もりします。';
  } else if (minimumStaff) {
    const basis = eventType === 'festival' ? '1ステージで複数の出演者が入れ替わる想定です。'
      : eventType === 'other' ? 'バンド演奏を含む複数の演目と、ステージ転換を想定しています。'
      : '来場者数と会場に合わせて、スピーカーの追加と設営人員を見込んでいます。';
    reason = basis + '会場や進行により金額は変わります。';
  }
  return { amount: laborWithTax + gearWithTax, reason, minimumStaff, staffCount };
}

function setupEstimator() {
  const byId = id => document.getElementById(id);
  const form = byId('estimate-form');
  const mail = byId('estimate-mail');
  const address = mail.getAttribute('href');
  const textBox = byId('estimate-text');
  const copyState = byId('copy-state');
  const number = new Intl.NumberFormat('ja-JP');

  const staffOptions = form.querySelectorAll('input[name="staff"]');
  // 条件を戻したときは、自動で引き上げた人数を残さず元の希望人数に戻す。
  let requestedStaff = form.elements.namedItem('staff').value;

  function showCount(name, visible, error) {
    byId(name + '-details').hidden = !visible;
    byId(name + '-count').setAttribute('aria-invalid', error ? 'true' : 'false');
    byId(name + '-error').hidden = !error;
    byId(name + '-error').textContent = error;
  }

  function update() {
    const values = Object.fromEntries(new FormData(form));
    values.staff = requestedStaff;
    const { duration, people } = scheduleDetails(values);
    const { amount, reason, minimumStaff, staffCount } = calculateEstimate(values);
    const hasAmount = amount !== null;
    const missingCount = !duration || !people;
    const hasInstallation = values.plan === 'equipment' && values.days !== '1';
    showCount('day', values.days === '4', duration ? '' : '4以上の整数を入力してください。');
    showCount('audience', values.audience === 'more', people ? '' : '1,001以上の整数を入力してください。');
    byId('installation-details').hidden = !hasInstallation;
    for (const option of staffOptions) {
      option.disabled = Number(option.value) < minimumStaff;
      option.checked = Number(option.value) === staffCount;
    }
    byId('staff-minimum').hidden = !minimumStaff;
    byId('staff-minimum').textContent = minimumStaff
      ? '設営・転換のため、この条件ではステージスタッフを' + minimumStaff + '名以上で試算します。' : '';

    const label = name => {
      const field = form.elements.namedItem(name);
      return field.selectedOptions
        ? field.selectedOptions[0].textContent
        : form.querySelector('input[name="' + name + '"]:checked').nextElementSibling.textContent;
    };
    const dayLabel = duration ? number.format(duration) + '日' : '4日以上（日数未定）';
    const peopleLabel = values.audience === 'more' && people ? number.format(people) + '人' : label('audience');
    const plan = 'オペレーター1名（' + label('plan') + '）';
    const staff = staffCount ? 'ステージスタッフ ' + staffCount + '名 × ' + dayLabel : 'ステージスタッフなし';
    const schedule = '拘束' + dayLabel + ' ／ 前日夜の仕込み' + label('setup');
    const installation = hasInstallation ? '機材設置：' + label('installation') : '';
    const event = label('eventType') + '（' + label('venue') + '）';
    const attendance = '入場' + label('admission') + ' ／ 来場者数 ' + peopleLabel + '／日';
    const result = hasAmount ? number.format(amount) + '円（税込）' : '個別相談';
    const scope = [
      !hasAmount ? '' : values.plan === 'equipment' ? '機材の設営・調整・撤収を含みます。' : '機材の持ち込みは含みません。',
      hasAmount && minimumStaff ? '複数ステージや追加機材は別途お見積もりします。' : '',
      values.eventType === 'karaoke' ? 'カラオケ機器の手配は別途です。' : '',
      hasInstallation && hasAmount && values.installation === 'stay' ? '据え置きの場合、2日目以降の機材費は初日の70％です。' : '',
      values.setup === 'yes' && hasAmount ? '前日夜の仕込みはオペレーター1名で行う想定です。' : '',
      hasAmount ? '交通・宿泊費は別途ご相談ください。' : '会場図や進行表がお手元にあれば、メールに添付していただけます。'
    ].join('');

    byId('estimate-label').textContent = hasAmount ? 'ご予算の目安' : 'お見積もりについて';
    const display = hasAmount ? number.format(amount) : missingCount && values.admission === 'free' ? '入力待ち' : result;
    byId('estimate-amount').textContent = display;
    byId('estimate-amount').classList.toggle('long-amount', display.length > 8);
    byId('estimate-unit').hidden = !hasAmount;
    byId('estimate-note').textContent = reason;
    byId('estimate-plan').textContent = plan;
    byId('estimate-setup').textContent = schedule;
    byId('estimate-staff').textContent = staff;
    byId('estimate-installation').hidden = !hasInstallation;
    byId('estimate-installation').textContent = installation;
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
      '【希望条件】', plan, schedule, staff, ...(installation ? [installation] : []), event, attendance, '',
      '【シミュレーターの結果】', hasAmount ? '概算 ' + result : result,
      ...(hasAmount && minimumStaff ? [reason] : []), '',
      '【その他のご希望】', ''
    ].join('\r\n');
    mail.href = address + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    textBox.value = body;
    textBox.hidden = true;
    copyState.textContent = '';
  }

  form.addEventListener('change', event => {
    if (event.target.name === 'staff') requestedStaff = event.target.value;
    update();
  });
  form.addEventListener('input', event => {
    if (event.target.type === 'text') update();
  });
  form.addEventListener('reset', () => requestAnimationFrame(() => {
    requestedStaff = form.elements.namedItem('staff').value;
    update();
  }));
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
