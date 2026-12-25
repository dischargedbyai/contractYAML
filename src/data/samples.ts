export interface ContractVersion {
  id: string;
  label: string;
  note: string;
  createdAt: string;
  content: string;
}

export interface ContractDocument {
  id: string;
  name: string;
  description: string;
  versions: ContractVersion[];
}

export const PAYMENT_API_V1_0 = `# Payment Platform Contract v1.0
# Canonical OpenAPI 3.1 specification for core payment flows
openapi: 3.1.0
info:
  title: Core Payment API
  version: 1.0.0
  description: Synchronous payment intent, settlement, and refund contract.
servers:
  - url: https://api.payments.internal/v1
    description: Production gateway

x-defaults:
  currency: &currency_code
    type: string
    enum:
      - USD
      - EUR
      - GBP
      - JPY
    description: ISO 4217 three-letter currency code.
  amount: &money_amount
    type: number
    minimum: 1
    maximum: 99999999
    description: Monetary amount in minor units.
  legacyRetry: &legacy_retry_policy
    maxAttempts: 3
    backoffMs: 250

paths:
  /v1/payments:
    post:
      operationId: createPayment
      summary: Create a payment intent
      description: Initializes a new payment intent for authorization or immediate capture.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CreatePaymentRequest'
      responses:
        '201':
          description: Payment intent created.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/PaymentIntent'
        '400':
          description: Validation error.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /v1/payments/{paymentId}:
    get:
      operationId: getPayment
      summary: Retrieve a payment intent
      parameters:
        - name: paymentId
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Payment intent found.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/PaymentIntent'
        '404':
          description: Payment not found.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
    delete:
      operationId: cancelPayment
      summary: Cancel an uncaptured payment intent
      parameters:
        - name: paymentId
          in: path
          required: true
          schema:
            type: string
      responses:
        '204':
          description: Payment intent canceled.

  /v1/refunds:
    post:
      operationId: createRefund
      summary: Issue a refund
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/RefundRequest'
      responses:
        '201':
          description: Refund accepted.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/RefundRecord'

components:
  schemas:
    Currency: *currency_code

    Money:
      type: object
      description: Immutable currency and minor-unit amount pair.
      required:
        - amount
        - currency
      properties:
        amount: *money_amount
        currency:
          $ref: '#/components/schemas/Currency'

    CustomerRef:
      type: object
      description: Reference to a merchant customer record.
      required:
        - id
        - email
      properties:
        id:
          type: string
          minLength: 6
          maxLength: 64
        email:
          type: string
          format: email
        tier:
          type: string
          enum:
            - standard
            - enterprise

    CreatePaymentRequest:
      type: object
      description: Payload required to initialize a payment intent.
      required:
        - money
        - customer
        - captureMethod
      properties:
        money:
          $ref: '#/components/schemas/Money'
        customer:
          $ref: '#/components/schemas/CustomerRef'
        captureMethod:
          type: string
          enum:
            - automatic
            - manual
        idempotencyKey:
          type: string
          minLength: 8
          maxLength: 128

    PaymentIntent:
      type: object
      description: Canonical payment intent resource.
      required:
        - id
        - status
        - money
        - customer
        - customerEmail
        - createdAt
      properties:
        id:
          type: string
          minLength: 8
        status:
          type: string
          enum:
            - requires_payment_method
            - authorized
            - captured
            - canceled
        money:
          $ref: '#/components/schemas/Money'
        customer:
          $ref: '#/components/schemas/CustomerRef'
        customerEmail:
          type: string
          format: email
        createdAt:
          type: string
          format: date-time

    RefundRequest:
      type: object
      required:
        - paymentId
        - money
      properties:
        paymentId:
          type: string
        money:
          $ref: '#/components/schemas/Money'
        reason:
          type: string
          enum:
            - duplicate
            - fraudulent
            - requested_by_customer

    RefundRecord:
      type: object
      required:
        - id
        - paymentId
        - money
        - status
      properties:
        id:
          type: string
        paymentId:
          type: string
        money:
          $ref: '#/components/schemas/Money'
        status:
          type: string
          enum:
            - pending
            - succeeded
            - failed

    ErrorResponse:
      type: object
      required:
        - code
        - message
      properties:
        code:
          type: string
        message:
          type: string
        requestId:
          type: string
`;

export const PAYMENT_API_V1_1 = `# Payment Platform Contract v1.1
# Updated specification with capture endpoint and stricter minor-unit typing
openapi: 3.1.0
info:
  title: Core Payment API
  version: 1.1.0
  description: Synchronous payment intent, capture, settlement, and refund contract.
servers:
  - url: https://api.payments.internal/v1
    description: Production gateway cluster

x-defaults:
  amount: &money_amount
    type: integer
    minimum: 1
    maximum: 99999999
    description: Strict integer monetary amount in minor units.
  currency: &currency_code
    type: string
    enum:
      - USD
      - EUR
      - GBP
      - CAD
    description: Supported ISO 4217 settlement currencies.
  deprecatedHeader: &deprecated_webhook_header
    headerName: X-Legacy-Signature

paths:
  /v1/payments:
    post:
      operationId: createPayment
      summary: Create a payment intent
      description: Initializes a payment intent for authorization or automatic settlement.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CreatePaymentRequest'
      responses:
        '201':
          description: Payment intent created successfully.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/PaymentIntent'
        '400':
          description: Validation error.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /v1/payments/{paymentId}:
    get:
      operationId: getPayment
      summary: Retrieve a payment intent
      parameters:
        - name: paymentId
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Payment intent found.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/PaymentIntent'
        '404':
          description: Payment not found.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /v1/payments/{paymentId}/capture:
    post:
      operationId: capturePayment
      summary: Capture an authorized payment intent
      parameters:
        - name: paymentId
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Payment intent captured.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/PaymentIntent'

  /v1/refunds:
    post:
      operationId: createRefund
      summary: Issue a refund
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/RefundRequest'
      responses:
        '200':
          description: Refund accepted.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/RefundRecord'

components:
  schemas:
    Currency: *currency_code

    Money:
      type: object
      description: Immutable minor-unit amount and currency pair.
      required:
        - currency
        - amount
      properties:
        currency:
          $ref: '#/components/schemas/Currency'
        amount: *money_amount

    CustomerRef:
      type: object
      description: Reference to a merchant customer profile.
      required:
        - id
        - email
      properties:
        id:
          type: string
          minLength: 6
          maxLength: 64
        email:
          type: string
          format: email
        tier:
          type: string
          enum:
            - standard
            - enterprise

    CreatePaymentRequest:
      type: object
      description: Payload required to initialize a payment intent.
      required:
        - money
        - customer
        - captureMethod
      properties:
        money:
          $ref: '#/components/schemas/Money'
        customer:
          $ref: '#/components/schemas/CustomerRef'
        captureMethod:
          type: string
          enum:
            - automatic
            - manual
        idempotencyKey:
          type: string
          minLength: 8
          maxLength: 128
        statementDescriptor:
          type: string
          maxLength: 22

    PaymentIntent:
      type: object
      description: Canonical payment intent resource.
      required:
        - id
        - status
        - money
        - customer
        - createdAt
      properties:
        status:
          type: string
          enum:
            - requires_payment_method
            - authorized
            - captured
            - canceled
        id:
          type: string
          minLength: 8
        money:
          $ref: '#/components/schemas/Money'
        customer:
          $ref: '#/components/schemas/CustomerRef'
        riskScore:
          type: integer
          minimum: 0
          maximum: 100
        createdAt:
          type: string
          format: date-time

    RefundRequest:
      type: object
      required:
        - paymentId
        - money
      properties:
        paymentId:
          type: string
        money:
          $ref: '#/components/schemas/Money'
        reason:
          type: string
          enum:
            - duplicate
            - fraudulent
            - requested_by_customer

    RefundRecord:
      type: object
      required:
        - id
        - paymentId
        - money
        - status
      properties:
        id:
          type: string
        paymentId:
          type: string
        money:
          $ref: '#/components/schemas/Money'
        status:
          type: string
          enum:
            - pending
            - succeeded
            - failed

    ErrorResponse:
      type: object
      required:
        - code
        - message
      properties:
        code:
          type: string
        message:
          type: string
        requestId:
          type: string
`;

export const INITIAL_DOCUMENTS: ContractDocument[] = [
  {
    id: 'payment-api',
    name: 'payment-api.yaml',
    description: 'OpenAPI 3.1 Core Payment API specification',
    versions: [
      {
        id: 'payment-api@v1.0.0',
        label: 'v1.0.0',
        note: 'Baseline OpenAPI 3.1 contract',
        createdAt: '2026-12-10T09:00:00Z',
        content: PAYMENT_API_V1_0,
      },
      {
        id: 'payment-api@v1.1.0',
        label: 'v1.1.0',
        note: 'Capture endpoint, integer money, and currency updates',
        createdAt: '2026-12-20T14:30:00Z',
        content: PAYMENT_API_V1_1,
      },
    ],
  },
];

export function suggestNextVersionLabel(existingLabels: string[]): string {
  let maxMajor = 1;
  let maxMinor = 0;
  let found = false;

  for (const raw of existingLabels) {
    const match = raw.trim().match(/^v?(\d+)\.(\d+)(?:\.(\d+))?/i);
    if (match) {
      found = true;
      const major = Number(match[1]);
      const minor = Number(match[2]);
      if (major > maxMajor || (major === maxMajor && minor >= maxMinor)) {
        maxMajor = major;
        maxMinor = minor;
      }
    }
  }

  if (!found) {
    return `v1.${existingLabels.length}.0`;
  }
  return `v${maxMajor}.${maxMinor + 1}.0`;
}

export const SAMPLE_WIRE_PAYLOAD = JSON.stringify(
  {
    id: 'pi_90812734',
    status: 'captured',
    money: {
      amount: '4999',
      currency: 'JPY',
    },
    customer: {
      id: 'cus_440192',
      email: 'billing@acme.example',
      tier: 'enterprise',
    },
    legacyTraceId: 'trc_undocumented_01',
    createdAt: '2026-12-25T05:30:00Z',
  },
  null,
  2,
);
