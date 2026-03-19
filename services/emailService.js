import nodemailer from 'nodemailer';

class EmailService {
  constructor() {
    this.transporter = null;
    this.initializeTransporter();
  }

  initializeTransporter() {
    try {
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT) || 587,
        secure: false,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    } catch (error) {
      console.error('Failed to initialize email transporter:', error);
    }
  }

  async sendAlertEmail(alertData) {
    const { productName, endpoint, alertType, errorMessage, statusCode, responseTimeMs, timestamp } = alertData;

    const subject = `🚨 Alert: ${productName} - ${endpoint.name} is ${alertType.toUpperCase()}`;
    
    const html = this.generateAlertEmailTemplate({
      productName,
      endpoint,
      alertType,
      errorMessage,
      statusCode,
      responseTimeMs,
      timestamp,
      dashboardUrl: `${process.env.FRONTEND_URL}/products/${alertData.productId}`
    });

    const mailOptions = {
      from: process.env.SMTP_FROM,
      to: alertData.recipients.join(', '),
      subject,
      html,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      console.log(`Alert email sent: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('Failed to send alert email:', error);
      throw error;
    }
  }

  async sendInviteEmail(inviteData) {
    const { recipientEmail, inviterName, inviteToken, companyName } = inviteData;
    
    const subject = `You've been invited to ${companyName || 'Monitoring System'}`;
    const inviteUrl = `${process.env.FRONTEND_URL}/accept-invite?token=${inviteToken}`;
    
    const html = this.generateInviteEmailTemplate({
      inviterName,
      inviteUrl,
      companyName
    });

    const mailOptions = {
      from: process.env.SMTP_FROM,
      to: recipientEmail,
      subject,
      html,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      console.log(`Invite email sent: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('Failed to send invite email:', error);
      throw error;
    }
  }

  async testEmailConfiguration(testEmail) {
    const subject = 'Test Email - Monitoring System';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #10b981;">✅ Email Configuration Test</h2>
        <p>This is a test email to verify that your SMTP configuration is working correctly.</p>
        <p><strong>Sent at:</strong> ${new Date().toLocaleString()}</p>
        <p><strong>From:</strong> ${process.env.SMTP_FROM}</p>
        <p><strong>To:</strong> ${testEmail}</p>
        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 14px;">If you received this email, your email configuration is working properly.</p>
      </div>
    `;

    const mailOptions = {
      from: process.env.SMTP_FROM,
      to: testEmail,
      subject,
      html,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('Test email failed:', error);
      throw error;
    }
  }

  generateAlertEmailTemplate(data) {
    const { productName, endpoint, alertType, errorMessage, statusCode, responseTimeMs, timestamp, dashboardUrl } = data;
    
    const alertColor = alertType === 'down' ? '#ef4444' : alertType === 'slow' ? '#f59e0b' : '#ef4444';
    const alertIcon = alertType === 'down' ? '🔴' : alertType === 'slow' ? '🟡' : '🔴';
    
    return `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #f9fafb;">
        <div style="background-color: ${alertColor}; color: white; padding: 20px; text-align: center;">
          <h1 style="margin: 0; font-size: 24px;">${alertIcon} Monitoring Alert</h1>
        </div>
        
        <div style="padding: 30px;">
          <h2 style="color: #1f2937; margin-top: 0;">${productName} - ${endpoint.name}</h2>
          
          <div style="background-color: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0;">
            <h3 style="color: ${alertColor}; margin-top: 0;">Status: ${alertType.toUpperCase()}</h3>
            
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Endpoint:</td>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${endpoint.method} ${endpoint.path}</td>
              </tr>
              <tr>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Status Code:</td>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${statusCode || 'N/A'}</td>
              </tr>
              <tr>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Response Time:</td>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${responseTimeMs || 'N/A'}ms</td>
              </tr>
              <tr>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Time:</td>
                <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${new Date(timestamp).toLocaleString()}</td>
              </tr>
              ${errorMessage ? `
              <tr>
                <td style="padding: 8px; font-weight: bold;">Error Message:</td>
                <td style="padding: 8px; color: #ef4444;">${errorMessage}</td>
              </tr>
              ` : ''}
            </table>
          </div>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${dashboardUrl}" style="background-color: #3b82f6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
              View Dashboard
            </a>
          </div>
          
          <hr style="border: 1px solid #e5e7eb; margin: 30px 0;">
          <p style="color: #6b7280; font-size: 14px; text-align: center;">
            This alert was generated by the Monitoring System.<br>
            If you believe this is an error, please contact your system administrator.
          </p>
        </div>
      </div>
    `;
  }

  generateInviteEmailTemplate(data) {
    const { inviterName, inviteUrl, companyName } = data;
    
    return `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #f9fafb;">
        <div style="background-color: #3b82f6; color: white; padding: 20px; text-align: center;">
          <h1 style="margin: 0; font-size: 24px;">🎉 You're Invited!</h1>
        </div>
        
        <div style="padding: 30px;">
          <h2 style="color: #1f2937; margin-top: 0;">Join ${companyName || 'Monitoring System'}</h2>
          
          <p style="font-size: 16px; color: #4b5563;">
            ${inviterName} has invited you to join the monitoring system. Click the button below to set up your account and get started.
          </p>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${inviteUrl}" style="background-color: #10b981; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold; font-size: 16px;">
              Accept Invitation
            </a>
          </div>
          
          <div style="background-color: #fef3c7; border: 1px solid #f59e0b; border-radius: 6px; padding: 15px; margin: 20px 0;">
            <p style="margin: 0; color: #92400e; font-size: 14px;">
              <strong>Note:</strong> This invitation link will expire in 7 days. If you don't accept it by then, you'll need to request a new invitation.
            </p>
          </div>
          
          <hr style="border: 1px solid #e5e7eb; margin: 30px 0;">
          <p style="color: #6b7280; font-size: 14px; text-align: center;">
            If you didn't expect this invitation, you can safely ignore this email.
          </p>
        </div>
      </div>
    `;
  }
}

export default new EmailService();
