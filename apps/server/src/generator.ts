import type { TestCase } from './planner.js';

export function generatePlaywrightSpec(testCase: TestCase, projectName: string): string {
  const safeProjectName = projectName.replace(/['"\\]/g, '');
  const username = testCase.testData?.username ?? 'Admin';
  const password = testCase.testData?.password ?? 'admin123';
  const scenarioText = `${testCase.title} ${testCase.description} ${testCase.sourceRequirement}`.toLowerCase();
  const testTitle = `${testCase.testCaseId} - ${testCase.title}`.replace(/'/g, "\\'");

  let scenarioBody: string;
  if (/invalid|wrong|negative|error/.test(scenarioText)) {
    scenarioBody = `    await usernameField.fill(${JSON.stringify(username)});
    await passwordField.fill(${JSON.stringify(password === 'admin123' ? 'wrong-password' : password)});
    await submitButton.click();

    const invalidCredentialMessage = page.locator('.oxd-alert-content-text, [role="alert"], .text-danger, .error').first();
    await expect(invalidCredentialMessage).toBeVisible({ timeout: 15000 });`;
  } else if (/required|empty|missing|blank/.test(scenarioText) && /password/.test(scenarioText)) {
    scenarioBody = `    await usernameField.fill(${JSON.stringify(username)});
    await passwordField.fill('');
    await submitButton.click();

    const passwordRequired = page.locator('.oxd-input-field-error-message, [aria-invalid="true"] + span, .text-danger').first();
    await expect(passwordRequired).toBeVisible({ timeout: 15000 });`;
  } else if (/login|sign in|authentication/.test(scenarioText)) {
    scenarioBody = `    await usernameField.fill(${JSON.stringify(username)});
    await passwordField.fill(${JSON.stringify(password)});
    await submitButton.click();

    await expect(page).toHaveURL(/.*dashboard|.*pim|.*index/, { timeout: 15000 });
    const dashboardIndicator = page.locator('h6, h1, h2, span').filter({ hasText: /dashboard|pim|home/i }).first();
    await expect(dashboardIndicator).toBeVisible({ timeout: 15000 });`;
  } else {
    scenarioBody = `    await expect(page).toHaveURL(/.+/);
    await expect(page.locator('body')).toBeVisible();
    await expect(page.locator('body')).not.toBeEmpty();`;
  }

  return `import { test, expect } from '@playwright/test';

const projectName = ${JSON.stringify(safeProjectName)};
const baseUrl = process.env.BASE_URL ?? 'https://opensource-demo.orangehrmlive.com/web/index.php/auth/login';

test.use({
  headless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
  screenshot: 'only-on-failure',
  video: 'retain-on-failure',
  trace: 'retain-on-failure'
});

test('${testTitle}', async ({ page }, testInfo) => {
  test.info().annotations.push({
    type: 'sourceTestCaseId',
    description: ${JSON.stringify(testCase.testCaseId)}
  });

  const captureFailureScreenshot = async (label: string) => {
    const screenshotPath = testInfo.outputPath(label + '.png');
    await page.screenshot({ path: screenshotPath, fullPage: true });
    await testInfo.attach(label, { path: screenshotPath, contentType: 'image/png' });
  };

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const usernameField = page.locator('input[name="username"], input[name="txtUsername"], input[placeholder*=\"Username\" i], input[type="text"]').first();
    const passwordField = page.locator('input[name="password"], input[placeholder*=\"Password\" i], input[type="password"]').first();
    const submitButton = page.locator('button:has-text("Login"), button:has-text("Sign in"), button[type="submit"], input[type="submit"]').first();

${scenarioBody}

    // Source requirement: ${testCase.sourceRequirement.replace(/\n/g, ' ')}
    // Scenario: ${testCase.description.replace(/\n/g, ' ')}
    // Expected result: ${testCase.expectedResult.replace(/\n/g, ' ')}
  } catch (error) {
    await captureFailureScreenshot('failure-screenshot');
    throw error;
  }
});
`;
}

