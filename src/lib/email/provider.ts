export interface EmailProvider {
  sendEmail(input: {
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
  }): Promise<{ status: "sent" | "simulated"; providerMessageId: string }>;
}

export class MockEmailProvider implements EmailProvider {
  async sendEmail(input: {
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
  }): Promise<{ status: "sent" | "simulated"; providerMessageId: string }> {
    // Simulate short network delay
    await new Promise((resolve) => setTimeout(resolve, 300));
    
    // Generate a mock message ID
    const providerMessageId = `mock-msg-${Math.random().toString(36).substring(2, 11)}@simulated.mail`;
    
    return {
      status: "simulated",
      providerMessageId,
    };
  }
}

export function getEmailProvider(): EmailProvider {
  const providerType = process.env.EMAIL_PROVIDER || "mock";
  if (providerType === "mock") {
    return new MockEmailProvider();
  }
  return new MockEmailProvider(); // Default to mock for safety
}
