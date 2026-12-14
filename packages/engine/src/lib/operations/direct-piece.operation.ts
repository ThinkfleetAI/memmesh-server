import {
    EngineResponse,
    EngineResponseStatus,
    ExecuteActionResponse,
    ExecuteDirectPieceOperation,
    FlowActionType,
    PropertyExecutionType,
    StepOutputStatus,
} from '@activepieces/shared'
import { EngineConstants } from '../handler/context/engine-constants'
import { FlowExecutorContext } from '../handler/context/flow-execution-context'
import { flowExecutor } from '../handler/flow-executor'
import { pieceLoader } from '../helper/piece-loader'
import { PieceAction } from '@activepieces/shared'

/**
 * Direct piece execution — runs a single piece action with pre-resolved input.
 * No shadow flow, no LLM property resolution. ~20-50ms vs ~200ms for shadow flows.
 */
export const directPieceOperation = {
    async execute(operation: ExecuteDirectPieceOperation): Promise<EngineResponse<ExecuteActionResponse>> {
        try {
            // Validate the piece and action exist
            await pieceLoader.getPieceAndActionOrThrow({
                pieceName: operation.pieceName,
                pieceVersion: operation.pieceVersion,
                actionName: operation.actionName,
                devPieces: EngineConstants.DEV_PIECES,
            })

            const stepName = operation.actionName

            const step: PieceAction = {
                name: stepName,
                displayName: stepName,
                type: FlowActionType.PIECE,
                settings: {
                    input: operation.input,
                    actionName: operation.actionName,
                    pieceName: operation.pieceName,
                    pieceVersion: operation.pieceVersion,
                    propertySettings: Object.fromEntries(
                        Object.keys(operation.input).map((key) => [key, {
                            type: PropertyExecutionType.MANUAL,
                            schema: undefined,
                        }]),
                    ),
                },
                valid: true,
            }

            const constants = EngineConstants.fromDirectPieceInput(operation)
            const output = await flowExecutor.getExecutorForAction(step.type).handle({
                action: step,
                executionState: FlowExecutorContext.empty(),
                constants,
            })

            const stepResult = output.steps[stepName]
            if (!stepResult) {
                return {
                    status: EngineResponseStatus.OK,
                    response: {
                        success: false,
                        input: operation.input,
                        output: undefined,
                        message: 'Step produced no output',
                    },
                }
            }

            return {
                status: EngineResponseStatus.OK,
                response: {
                    success: stepResult.status === StepOutputStatus.SUCCEEDED,
                    input: stepResult.input ?? operation.input,
                    output: stepResult.output,
                    message: stepResult.errorMessage?.toString(),
                },
            }
        }
        catch (error) {
            return {
                status: EngineResponseStatus.OK,
                response: {
                    success: false,
                    input: operation.input,
                    output: undefined,
                    message: `Direct piece execution failed: ${error instanceof Error ? error.message : String(error)}`,
                },
            }
        }
    },
}
