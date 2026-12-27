import { expect, test } from '@playwright/test';
import { LONG_NAME, NOW, openWithItems, rows, textField, timeField } from '../helpers/e2e';

// 夜に試すと「入らない」が付くので、時刻をそろえる
test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('R1・R9: 書いて、直して、削除した結果が、開き直しても残る', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('思いついたことを、上に書いてください')).toBeVisible();

  await textField(page).fill('洗濯 40分');
  await page.keyboard.press('Enter');
  await expect(textField(page)).toBeFocused();
  await page.keyboard.insertText('読書');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('買い物 1h');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['買い物1時間', '読書仮 30分', '洗濯40分']);

  await page.getByRole('button', { name: /^洗濯 ?40分/ }).click();
  await page.getByRole('textbox', { name: '名前' }).fill('洗濯と乾燥');
  await page.getByRole('button', { name: '長くする' }).click();
  await page.getByRole('button', { name: '閉じる' }).first().click();
  await page.getByRole('button', { name: '買い物を削除' }).click();

  await page.reload();
  await expect(rows(page)).toHaveText(['読書仮 30分', '洗濯と乾燥45分']);
});

test('R9: アプリ自身のファイル以外に、通信しない', async ({ page, baseURL }) => {
  // 読んでよいのは、公開したファイルだけ。書いた内容を URL や本文に付けて送ることも許さない
  const ownFile = new RegExp(`^${baseURL}(assets/[\\w.-]+)?$`);
  const outside: string[] = [];
  page.on('request', (request) => {
    const isOwnFile = request.method() === 'GET' && ownFile.test(request.url());
    if (!isOwnFile) outside.push(`${request.method()} ${request.url()}`);
  });
  page.on('websocket', (socket) => outside.push(socket.url()));
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('./');
  await textField(page).fill('洗濯 40分');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '洗濯を削除' }).click();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.waitForTimeout(500);

  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('R1: 日本語の変換を確定する Enter では追加しない。変換の途中でも「追加」は押せる', async ({
  page,
}) => {
  await page.goto('./');
  await textField(page).click();
  const cdp = await page.context().newCDPSession(page);
  const compose = (text: string) =>
    cdp.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });

  await compose('せんたく');
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 229,
  });
  await cdp.send('Input.insertText', { text: '洗濯' });
  await expect(textField(page)).toHaveValue('洗濯');
  await expect(rows(page)).toHaveCount(0);

  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['洗濯仮 30分']);

  await compose('読書');
  await page.getByRole('button', { name: '追加' }).click();
  await expect(rows(page)).toHaveText(['読書仮 30分', '洗濯仮 30分']);
  await expect(textField(page)).toHaveValue('');
  await expect(textField(page)).toBeFocused();
});

test('R12: 手数の上限を守る', async ({ page }) => {
  await page.goto('./');
  // 1つの欄に入れる、キーを押す、押す、を1手と数える
  let steps = 0;
  const write = async (text: string) => {
    steps++;
    await textField(page).fill(text);
  };
  const press = async (key: string) => {
    steps++;
    await page.keyboard.press(key);
  };
  const longer = async () => {
    steps++;
    await page.getByRole('button', { name: '長くする' }).click();
  };
  const count = async (work: () => Promise<void>) => {
    steps = 0;
    await work();
    return steps;
  };

  const plain = await count(async () => {
    await write('洗濯');
    await press('Enter');
  });
  const oneStep = await count(async () => {
    await write('読書');
    await longer();
    await press('Enter');
  });
  const oddTime = await count(async () => {
    await write('掃除');
    await longer();
    await longer();
    await longer();
    await press('Enter');
  });
  const longTime = await count(async () => {
    await write('映画');
    steps++;
    await timeField(page).fill('3h');
    await press('Enter');
  });
  await expect(rows(page)).toHaveText(['映画3時間', '掃除1時間15分', '読書45分', '洗濯仮 30分']);
  expect({ plain, oneStep, oddTime, longTime }).toEqual({
    plain: 2,
    oneStep: 3,
    oddTime: 5,
    longTime: 3,
  });

  await page.getByRole('button', { name: '映画を削除' }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(rows(page)).toHaveCount(4);
});

test('R12: キーボードだけで、書く、時間を変える、直す、削除、元に戻すができる', async ({
  page,
}) => {
  const { keyboard } = page;
  await page.goto('./');
  // 描かれる前に送ったキーは、ブラウザが捨てる
  await expect(textField(page)).toBeInViewport();
  await keyboard.press('Tab');
  await expect(textField(page)).toBeFocused();
  await keyboard.insertText('洗濯');
  await keyboard.press('Tab');
  await keyboard.press('Tab');
  await keyboard.press('Tab');
  await expect(timeField(page)).toBeFocused();
  await keyboard.press('ArrowUp');
  await keyboard.press('Tab');
  await keyboard.press('Space');
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['洗濯1時間']);

  await expect(textField(page)).toBeFocused();
  await keyboard.press('ArrowDown');
  await keyboard.press('Tab');
  await keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '直す' });
  await expect(dialog).toBeVisible();
  // 指で使う端末では、キーボードを出さないよう、名前の欄にフォーカスしない
  if (test.info().project.name === 'mobile') await keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: '名前' })).toBeFocused();
  await keyboard.press('End');
  await keyboard.insertText('と乾燥');
  await keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(rows(page)).toHaveText(['洗濯と乾燥1時間']);

  await keyboard.press('Tab');
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(0);
  const undo = page.getByRole('button', { name: '元に戻す' });
  for (let i = 0; i < 5 && !(await undo.evaluate((e) => e === document.activeElement)); i++) {
    await keyboard.press('Tab');
  }
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['洗濯と乾燥1時間']);
  await expect(page.getByRole('button', { name: /^洗濯と乾燥 ?1時間/ })).toBeFocused();
});

test('R9: 2つのタブで書いても、どちらの内容も消えず、触らなくても出る', async ({
  page,
  context,
}) => {
  await page.goto('./');
  const other = await context.newPage();
  await other.goto('./');
  await textField(page).fill('1つめのタブ');
  await page.keyboard.press('Enter');
  await expect(rows(other)).toHaveText(['1つめのタブ仮 30分']);
  await textField(other).fill('2つめのタブ');
  await other.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['2つめのタブ仮 30分', '1つめのタブ仮 30分']);
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
});

test('R9: 保存が使えないブラウザでも書けて、保存できないと知らせる', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await page.goto('./');
  const notice = page.locator('.problem');
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(notice).toContainText('この端末に保存できませんでした');
  await textField(page).fill('洗濯');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['洗濯仮 30分']);
  await expect(notice).toBeInViewport({ ratio: 1 });
});

test('R12: 200件あっても、書いてすぐ一覧に出る', async ({ page }) => {
  await openWithItems(page, 200);
  await textField(page).fill('洗濯');
  const took = await page.evaluate(async () => {
    const start = performance.now();
    document.querySelector('form')?.requestSubmit();
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    return performance.now() - start;
  });
  await expect(rows(page)).toHaveCount(201);
  await expect(rows(page).nth(3)).toContainText(LONG_NAME);
  expect(took).toBeLessThan(200);
});

test('時間の欄で ↑ を押してすぐ次の部品に移っても、フォーカスが戻らない', async ({ page }) => {
  await page.goto('./');
  await textField(page).fill('洗濯');
  await timeField(page).focus();
  const longer = page.getByRole('button', { name: '長くする' });
  // 間を空けずに続けて起こす
  await longer.evaluate((button) => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
    );
    button.focus();
  });
  await page.waitForTimeout(100);
  await expect(longer).toBeFocused();
  await expect(timeField(page)).toHaveValue('45分');
});

test('R1: 時間を決めてから文を消して閉じると、次に書くものに前の時間が付かない', async ({
  page,
}) => {
  await page.goto('./');
  const closings = [
    () => page.keyboard.press('Escape'),
    () => page.getByRole('main').click({ position: { x: 5, y: 150 } }),
    async () => {
      await timeField(page).fill('90');
      await page.getByRole('main').click({ position: { x: 5, y: 150 } });
    },
  ];
  for (const close of closings) {
    await textField(page).fill('長押し');
    await page.getByRole('button', { name: '長くする' }).click();
    await textField(page).fill('');
    await expect(timeField(page)).toHaveValue('45分');
    await close();
    await expect(timeField(page)).toBeHidden();
    await textField(page).fill('次');
    await page.keyboard.press('Enter');
    await expect(rows(page).first()).toHaveText('次仮 30分');
    await page.getByRole('button', { name: '次を削除' }).click();
  }
});
