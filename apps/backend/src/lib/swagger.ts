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
        Level: {
          type: "object",
          description:
            "Nível de aula (tabela Level). Quem escolhe um nível manda só o id. position é a ordem do mais fraco pro mais forte; canJoinLowerLevels diz se quem é desse nível também entra em turma de nível mais fraco.",
          properties: {
            id: { type: "integer", example: 1 },
            name: { type: "string", example: "Iniciante" },
            position: { type: "integer", example: 1 },
            canJoinLowerLevels: { type: "boolean", example: false },
          },
          required: ["id", "name", "position", "canJoinLowerLevels"],
        },
        Court: {
          type: "object",
          description: "Uma turma (quadra) do horário, exclusiva de um nível.",
          properties: {
            id: { type: "integer", example: 1 },
            classLevel: { $ref: "#/components/schemas/Level" },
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
                      classLevel: { $ref: "#/components/schemas/Level" },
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
            levelId: {
              type: "integer",
              description: "Id de um nível ativo (GET /api/levels).",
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
                userId: { type: "integer" },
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
              nullable: true,
              allOf: [{ $ref: "#/components/schemas/Level" }],
              description:
                "Nível da turma da inscrição (null = aguardando nível).",
            },
            createdAt: { type: "string", format: "date-time" },
          },
          required: ["id", "studentName", "side", "classLevel", "createdAt"],
        },
        AdminEnrollment: {
          description:
            "Inscrição no detalhe do admin: a visão pública mais userId, o nível, a quadra montada e o comprovante.",
          allOf: [
            { $ref: "#/components/schemas/PublicEnrollment" },
            {
              type: "object",
              properties: {
                userId: { type: "integer" },
                level: {
                  nullable: true,
                  allOf: [{ $ref: "#/components/schemas/Level" }],
                  description: "Nível atual da pessoa.",
                },
                courtId: { type: "integer", nullable: true },
                receipt: {
                  nullable: true,
                  allOf: [{ $ref: "#/components/schemas/Receipt" }],
                },
              },
              required: ["userId", "level", "courtId", "receipt"],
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
                classLevel: { $ref: "#/components/schemas/Level" },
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
                        levelId: {
                          type: "integer",
                          description:
                            "Id de um nível ativo (GET /api/levels).",
                        },
                      },
                      required: ["levelId"],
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
                  courts: [{ levelId: 1 }, { levelId: 2 }],
                  enrollees: [{ userId: 12 }, { userId: 15 }],
                },
              ],
            },
          },
          required: ["date", "timeSlots"],
        },
        AdminEnrollInput: {
          type: "object",
          description:
            "Usuário cadastrado a inscrever; entra no lado preferido do perfil dele.",
          required: ["userId"],
          properties: {
            userId: { type: "integer", example: 1 },
            courtLevelId: {
              type: "integer",
              description:
                "Só na inscrição avulsa: nível da turma escolhida (um em que o nível da pessoa entra). Sem ele, a pessoa entra na turma do próprio nível.",
              example: 4,
            },
          },
        },
        Student: {
          type: "object",
          description: "Uma conta de aluno.",
          properties: {
            id: { type: "integer", example: 1 },
            name: { type: "string", example: "Maria Silva" },
            photoUrl: { type: "string", nullable: true },
            side: { type: "string", enum: ["LEFT", "RIGHT"], nullable: true },
            level: {
              nullable: true,
              allOf: [{ $ref: "#/components/schemas/Level" }],
            },
            phone: {
              type: "string",
              nullable: true,
              example: "(11) 9****-5678",
              description: "Celular mascarado (só contas por celular).",
            },
            lastEnrolledAt: {
              type: "string",
              nullable: true,
              example: "2026-11-14",
              description: "Dia do último horário em que se inscreveu.",
            },
          },
        },
        CreateGuestInput: {
          type: "object",
          required: ["name", "side"],
          properties: {
            name: {
              type: "string",
              minLength: 1,
              maxLength: 100,
              description: "Apelido do convidado.",
            },
            side: { type: "string", enum: ["LEFT", "RIGHT"] },
            levelId: {
              type: "integer",
              nullable: true,
              description:
                "Opcional; id de um nível ativo. Sem nível, a inscrição aguarda classificação.",
            },
          },
        },
        SetLevelInput: {
          type: "object",
          required: ["levelId"],
          properties: {
            levelId: {
              type: "integer",
              nullable: true,
              description: "Id de um nível ativo; null volta pra sem nível.",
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
              nullable: true,
              allOf: [{ $ref: "#/components/schemas/Level" }],
              description:
                "Nível dado pelo admin; null = ainda não classificado.",
            },
            phone: {
              type: "string",
              nullable: true,
              example: "(11) 9****-5678",
              description: "Celular sempre mascarado; null em conta Google.",
            },
            hasPassword: {
              type: "boolean",
              description: "Conta por celular tem senha; conta Google não.",
            },
            mustChangePassword: {
              type: "boolean",
              description:
                "Senha provisória definida pelo admin: o front obriga a trocar.",
            },
          },
          required: [
            "id",
            "name",
            "email",
            "phone",
            "photoUrl",
            "role",
            "preferredSide",
            "level",
            "hasPassword",
            "mustChangePassword",
          ],
        },
        UserSearchResult: {
          type: "object",
          properties: {
            id: { type: "integer", example: 1 },
            name: { type: "string", example: "Maria Silva" },
            photoUrl: { type: "string", nullable: true },
            preferredSide: {
              type: "string",
              nullable: true,
              enum: ["LEFT", "RIGHT"],
            },
            phone: {
              type: "string",
              nullable: true,
              example: "(11) 9****-5678",
              description: "Celular mascarado (só contas por celular).",
            },
          },
          required: ["id", "name", "photoUrl", "preferredSide", "phone"],
        },
        RegisterInput: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1, maxLength: 100 },
            phone: {
              type: "string",
              example: "(11) 91234-5678",
              description: "Celular brasileiro com DDD, em qualquer máscara.",
            },
            preferredSide: { type: "string", enum: ["LEFT", "RIGHT"] },
            password: { type: "string", minLength: 8, maxLength: 128 },
            acceptPrivacyNotice: { type: "boolean", enum: [true] },
          },
          required: [
            "name",
            "phone",
            "preferredSide",
            "password",
            "acceptPrivacyNotice",
          ],
        },
        PhoneLoginInput: {
          type: "object",
          properties: {
            phone: { type: "string", example: "(11) 91234-5678" },
            password: { type: "string", maxLength: 128 },
          },
          required: ["phone", "password"],
        },
        ChangePasswordInput: {
          type: "object",
          properties: {
            currentPassword: { type: "string", maxLength: 128 },
            newPassword: { type: "string", minLength: 8, maxLength: 128 },
          },
          required: ["currentPassword", "newPassword"],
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
