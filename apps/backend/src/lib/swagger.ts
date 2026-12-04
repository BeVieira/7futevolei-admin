import swaggerJsdoc from "swagger-jsdoc";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "7futevolei-admin API",
      version: "1.0.0",
      description: "API de administração de aulas do 7futevolei-admin.",
    },
    servers: [{ url: "http://localhost:3333", description: "Local" }],
    components: {
      securitySchemes: {
        cronSecret: {
          type: "http",
          scheme: "bearer",
          description:
            "Header `Authorization: Bearer <CRON_SECRET>`, exigido pelas rotas de job (/api/jobs/*) chamadas pelo cron externo.",
        },
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "access_token",
          description:
            "Cookie httpOnly setado pelo callback do login com Google, POST /api/auth/google/callback (e renovado por /api/auth/refresh). Exigido pelas rotas de usuário logado; as administrativas exigem também papel ADMIN (403 sem ele).",
        },
      },
      schemas: {
        Court: {
          type: "object",
          description: "Uma turma (quadra) do horário, exclusiva de um nível.",
          properties: {
            id: { type: "integer", example: 1 },
            classLevel: {
              type: "string",
              enum: ["Iniciante", "Intermediário", "Avançado"],
            },
            capacity: { type: "integer", example: 8 },
          },
          required: ["id", "classLevel", "capacity"],
        },
        TimeSlotBase: {
          type: "object",
          description:
            "Horário: onde o aluno se inscreve. capacity é a soma das turmas; cada lado de uma turma tem metade da capacidade dela.",
          properties: {
            id: { type: "integer", example: 1 },
            date: { type: "string", format: "date-time" },
            startTime: { type: "string", example: "07:00" },
            endTime: { type: "string", example: "08:00" },
            lockAt: { type: "string", nullable: true, example: "20:00" },
            isLocked: { type: "boolean" },
            capacity: { type: "integer", example: 16 },
            courts: {
              type: "array",
              items: { $ref: "#/components/schemas/Court" },
            },
            confirmedCount: { type: "integer" },
            waitlistCount: { type: "integer" },
          },
        },
        TimeSlotSummary: {
          allOf: [
            { $ref: "#/components/schemas/TimeSlotBase" },
            {
              type: "object",
              properties: {
                confirmedLeft: { type: "array", items: { type: "string" } },
                confirmedRight: { type: "array", items: { type: "string" } },
                waitlist: { type: "array", items: { type: "string" } },
                awaiting: {
                  type: "array",
                  items: { type: "string" },
                  description:
                    "Inscritos aguardando o admin dar o nível (não ocupam vaga).",
                },
                lineups: {
                  type: "array",
                  description: "As turmas do horário: nível e nomes por lado.",
                  items: {
                    type: "object",
                    properties: {
                      courtId: { type: "integer" },
                      classLevel: { type: "string" },
                      capacity: { type: "integer" },
                      left: { type: "array", items: { type: "string" } },
                      right: { type: "array", items: { type: "string" } },
                      waitlistCount: {
                        type: "integer",
                        description:
                          "Quantos esperam vaga no nível desta turma.",
                      },
                    },
                  },
                },
              },
            },
          ],
        },
        TimeSlotDetail: {
          allOf: [
            { $ref: "#/components/schemas/TimeSlotBase" },
            {
              type: "object",
              properties: {
                confirmed: {
                  type: "array",
                  items: { $ref: "#/components/schemas/PublicEnrollment" },
                },
                waitlist: {
                  type: "array",
                  items: { $ref: "#/components/schemas/PublicEnrollment" },
                },
                awaiting: {
                  type: "array",
                  items: { $ref: "#/components/schemas/PublicEnrollment" },
                },
              },
            },
          ],
        },
        AdminTimeSlotDetail: {
          allOf: [
            { $ref: "#/components/schemas/TimeSlotBase" },
            {
              type: "object",
              properties: {
                confirmed: {
                  type: "array",
                  items: { $ref: "#/components/schemas/AdminEnrollment" },
                },
                waitlist: {
                  type: "array",
                  items: { $ref: "#/components/schemas/AdminEnrollment" },
                },
                awaiting: {
                  type: "array",
                  items: { $ref: "#/components/schemas/AdminEnrollment" },
                },
              },
            },
          ],
        },
        UpdateTimeSlotInput: {
          type: "object",
          properties: {
            startTime: { type: "string", example: "07:00" },
            endTime: { type: "string", example: "08:00" },
            lockAt: { type: "string", nullable: true, example: "20:00" },
          },
        },
        UpdateCourtInput: {
          type: "object",
          description:
            "Mande ao menos um dos campos. O nível só muda com a turma vazia de confirmados (409).",
          properties: {
            classLevel: {
              type: "string",
              enum: ["Iniciante", "Intermediário", "Avançado"],
            },
            capacity: { type: "integer", minimum: 1, maximum: 20 },
          },
        },
        EnrollmentResult: {
          type: "object",
          properties: {
            enrollment: {
              type: "object",
              properties: {
                id: { type: "integer" },
                timeSlotId: { type: "integer" },
                userId: { type: "integer", nullable: true },
                guestId: { type: "integer", nullable: true },
                studentName: { type: "string", example: "Maria Silva" },
                side: { type: "string", enum: ["LEFT", "RIGHT"] },
                status: {
                  type: "string",
                  enum: ["CONFIRMED", "WAITLISTED", "AWAITING_LEVEL"],
                },
                createdAt: { type: "string", format: "date-time" },
              },
            },
            confirmedCount: { type: "integer" },
            waitlistCount: { type: "integer" },
            capacity: { type: "integer" },
          },
        },
        ClassOpeningNotification: {
          type: "object",
          properties: {
            classDate: { type: "string", example: "2026-11-20" },
            sentAt: { type: "string", format: "date-time" },
            devicesNotified: { type: "integer" },
          },
        },
        PublicEnrollment: {
          type: "object",
          description:
            "Inscrição no detalhe público do horário: só nome exibido e lado.",
          properties: {
            id: { type: "integer", example: 1 },
            studentName: { type: "string", example: "Maria Silva" },
            side: { type: "string", enum: ["LEFT", "RIGHT"] },
            classLevel: {
              type: "string",
              nullable: true,
              description:
                "Nível da turma da inscrição (null = aguardando nível).",
            },
            createdAt: { type: "string", format: "date-time" },
          },
          required: ["id", "studentName", "side", "classLevel", "createdAt"],
        },
        AdminEnrollment: {
          description:
            "Inscrição no detalhe do admin: a visão pública mais quem é (userId/guestId — os dois null = convidado legado), o nível, a quadra montada e o comprovante.",
          allOf: [
            { $ref: "#/components/schemas/PublicEnrollment" },
            {
              type: "object",
              properties: {
                userId: { type: "integer", nullable: true },
                guestId: { type: "integer", nullable: true },
                level: {
                  type: "string",
                  nullable: true,
                  enum: ["Iniciante", "Intermediário", "Avançado"],
                },
                courtId: { type: "integer", nullable: true },
                receipt: {
                  nullable: true,
                  allOf: [{ $ref: "#/components/schemas/Receipt" }],
                },
              },
              required: ["userId", "guestId", "level", "courtId", "receipt"],
            },
          ],
        },
        Receipt: {
          type: "object",
          properties: {
            id: { type: "integer", example: 1 },
            enrollmentId: { type: "integer", example: 1 },
            filePath: {
              type: "string",
              example:
                "https://xxxx.supabase.co/storage/v1/object/public/receipts/uuid.jpg",
            },
            mimeType: { type: "string", example: "image/jpeg" },
            status: {
              type: "string",
              enum: ["PENDING", "APPROVED", "REJECTED"],
            },
            adminComment: { type: "string", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
          required: ["id", "filePath", "mimeType", "status"],
        },
        ReviewReceiptInput: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["APPROVED", "REJECTED"] },
            adminComment: {
              type: "string",
              description: "Obrigatório quando status é REJECTED.",
            },
          },
          required: ["status"],
        },
        MyEnrollment: {
          type: "object",
          properties: {
            enrollment: {
              type: "object",
              properties: {
                id: { type: "integer" },
                side: { type: "string", enum: ["LEFT", "RIGHT"] },
                status: {
                  type: "string",
                  enum: ["CONFIRMED", "WAITLISTED", "AWAITING_LEVEL"],
                },
                createdAt: { type: "string", format: "date-time" },
              },
            },
            timeSlot: {
              type: "object",
              properties: {
                id: { type: "integer" },
                date: { type: "string", format: "date-time" },
                startTime: { type: "string", example: "07:00" },
                endTime: { type: "string", example: "08:00" },
              },
            },
            court: {
              type: "object",
              nullable: true,
              description:
                "Quadra em que o admin colocou o aluno; null = a definir.",
              properties: {
                id: { type: "integer" },
                classLevel: { type: "string", nullable: true },
              },
            },
            receipt: {
              nullable: true,
              allOf: [{ $ref: "#/components/schemas/Receipt" }],
            },
          },
        },
        BulkCreateInput: {
          type: "object",
          description:
            "Posta o rascunho de um dia. Cada timeSlot é um horário (1h; endTime é calculado), com suas turmas (cada uma de um nível; capacidade 8) e as inscrições prévias do admin, na ordem em que entram — cada uma na 1ª turma do nível dela com vaga, senão na espera do nível; sem nível, aguardando nível. Tudo numa transação só: horário que já existe no dia, aluno sem lado no perfil, pessoa com nível sem turma no horário, pessoa duplicada no mesmo horário (409) ou inexistente (404) cancela o lote inteiro.",
          properties: {
            date: { type: "string", format: "date", example: "2026-11-20" },
            lockAt: {
              type: "string",
              pattern: "^([01]\\d|2[0-3]):([0-5]\\d)$",
              example: "20:00",
            },
            timeSlots: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  startTime: {
                    type: "string",
                    pattern: "^([01]\\d|2[0-3]):([0-5]\\d)$",
                    example: "07:00",
                  },
                  courts: {
                    type: "array",
                    minItems: 1,
                    maxItems: 8,
                    items: {
                      type: "object",
                      properties: {
                        classLevel: {
                          type: "string",
                          enum: ["Iniciante", "Intermediário", "Avançado"],
                        },
                      },
                      required: ["classLevel"],
                    },
                  },
                  enrollees: {
                    type: "array",
                    items: { $ref: "#/components/schemas/AdminEnrollInput" },
                  },
                },
                required: ["startTime", "courts"],
              },
              example: [
                {
                  startTime: "07:00",
                  courts: [
                    { classLevel: "Iniciante" },
                    { classLevel: "Intermediário" },
                  ],
                  enrollees: [
                    { userId: 12 },
                    { guestId: 3 },
                    { guestName: "João", side: "LEFT", level: "Iniciante" },
                  ],
                },
              ],
            },
          },
          required: ["date", "timeSlots"],
        },
        AdminEnrollInput: {
          type: "object",
          description:
            "Exatamente um entre userId (conta, entra no lado do perfil), guestId (convidado existente, no lado dele ou no side informado) e guestName + side (convidado novo, com level opcional).",
          properties: {
            level: {
              type: "string",
              nullable: true,
              enum: ["Iniciante", "Intermediário", "Avançado"],
              description: "Só com guestName: o nível do convidado novo.",
            },
            userId: { type: "integer", example: 1 },
            guestId: { type: "integer", example: 3 },
            guestName: { type: "string", example: "Maria Silva" },
            side: { type: "string", enum: ["LEFT", "RIGHT"] },
          },
        },
        GuestEnrollInput: {
          type: "object",
          required: ["guestName", "side"],
          properties: {
            guestName: { type: "string", example: "Maria Silva" },
            side: { type: "string", enum: ["LEFT", "RIGHT"] },
            deviceToken: {
              type: "string",
              description:
                "Código do aparelho devolvido numa inscrição anterior — reconhece o mesmo convidado (e o nível dele).",
            },
          },
        },
        GuestEnrollment: {
          type: "object",
          properties: {
            cancelToken: { type: "string" },
            timeSlotId: { type: "integer", example: 1 },
            enrollment: {
              type: "object",
              properties: {
                id: { type: "integer", example: 1 },
                studentName: { type: "string", example: "Maria Silva" },
                side: { type: "string", enum: ["LEFT", "RIGHT"] },
                status: {
                  type: "string",
                  enum: ["CONFIRMED", "WAITLISTED", "AWAITING_LEVEL"],
                },
                createdAt: { type: "string", format: "date-time" },
              },
            },
          },
        },
        Student: {
          type: "object",
          description: "Uma conta (kind user) ou um convidado (kind guest).",
          properties: {
            kind: { type: "string", enum: ["user", "guest"] },
            id: { type: "integer", example: 1 },
            name: { type: "string", example: "Maria Silva" },
            photoUrl: { type: "string", nullable: true },
            side: { type: "string", enum: ["LEFT", "RIGHT"], nullable: true },
            level: {
              type: "string",
              nullable: true,
              enum: ["Iniciante", "Intermediário", "Avançado"],
            },
            lastEnrolledAt: {
              type: "string",
              nullable: true,
              example: "2026-11-14",
              description: "Dia do último horário em que se inscreveu.",
            },
          },
        },
        SetLevelInput: {
          type: "object",
          required: ["level"],
          properties: {
            level: {
              type: "string",
              nullable: true,
              enum: ["Iniciante", "Intermediário", "Avançado"],
              description: "null volta pra sem nível.",
            },
          },
        },
        GuestDeviceTokensInput: {
          type: "object",
          required: ["deviceTokens"],
          properties: {
            deviceTokens: { type: "array", items: { type: "string" } },
          },
        },
        DeviceGuest: {
          type: "object",
          properties: {
            name: { type: "string", example: "João" },
            level: { type: "string", nullable: true },
            enrollmentsCount: { type: "integer" },
          },
        },
        MergeGuestInput: {
          type: "object",
          required: ["guestId", "into"],
          properties: {
            guestId: { type: "integer" },
            into: {
              type: "object",
              description: "Exatamente um: userId ou guestId.",
              properties: {
                userId: { type: "integer" },
                guestId: { type: "integer" },
              },
            },
          },
        },
        MergeResult: {
          type: "object",
          properties: {
            moved: { type: "integer" },
            conflicts: {
              type: "integer",
              description:
                "Inscrições que ficaram no convidado (o destino já estava naquele horário).",
            },
          },
        },
        UserProfile: {
          type: "object",
          properties: {
            id: { type: "integer", example: 1 },
            name: { type: "string", example: "Maria Silva" },
            email: {
              type: "string",
              nullable: true,
              example: "maria@gmail.com",
              description:
                "Decifrado do valor criptografado no banco; null se não foi possível.",
            },
            photoUrl: {
              type: "string",
              nullable: true,
              description: "URL da foto do Google, atualizada a cada login.",
            },
            role: { type: "string", enum: ["STUDENT", "ADMIN"] },
            preferredSide: {
              type: "string",
              enum: ["LEFT", "RIGHT"],
              nullable: true,
              description:
                "Lado da quadra em que o usuário é inscrito; null = ainda não escolheu (não pode se inscrever).",
            },
            level: {
              type: "string",
              nullable: true,
              enum: ["Iniciante", "Intermediário", "Avançado"],
              description:
                "Nível dado pelo admin; null = ainda não classificado.",
            },
          },
          required: [
            "id",
            "name",
            "email",
            "photoUrl",
            "role",
            "preferredSide",
            "level",
          ],
        },
        UpdateMyProfileInput: {
          type: "object",
          properties: {
            name: {
              type: "string",
              minLength: 1,
              maxLength: 100,
              example: "Maria Silva",
              description: "Espaços nas pontas são removidos.",
            },
            preferredSide: {
              type: "string",
              enum: ["LEFT", "RIGHT"],
              description:
                "Lado da quadra em que o usuário é inscrito. Uma vez escolhido, só troca.",
            },
          },
          description: "Mande ao menos um dos campos.",
        },
      },
    },
  },
  apis: ["./src/routes/*.ts"],
};

export const swaggerSpec = swaggerJsdoc(options);
